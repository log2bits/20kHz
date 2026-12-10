# Hosting and updating the database

`scripts/update-database.sh` does one full update:

1. Scrapes every source for measurements it doesn't have yet: every squig.link site in squig's registry (so new sites come in on their own), headphonedatabase.com, peqDB, AutoEQ, RTINGS and the local folders. RTINGS goes at one request a second, so its first run takes about half an hour. After that it only fetches new reviews and rechecks each saved graph once a week.
2. Fetches every site's targets again, DFs included. They're small, so this is a full fetch each time.
3. Packs a new database into `<dest>.next`.
4. Swaps it in only if packing worked. The old one stays as `<dest>.previous` until the next run.

It takes a lock, so a run that's still going when the timer fires again just gets skipped. A source that fails, like a site being down, doesn't stop the others.

## Settings

| Variable | Default | What it is |
| --- | --- | --- |
| `SCRAPER_OUT` | `scraper/out` | Scraped curves, the manifest and the AutoEQ clone. Keep it between runs, since it's what makes a run only fetch what's new. |
| `DB_DEST` | `web/public/db` | The folder the app serves the database from. |
| `LOCAL_DIR` | `scraper/local` | Folders of your own measurements. See `scraper/sources/local.js`. |

It needs Node 20 or newer, git, flock and a Rust toolchain. The first run builds the packer, later runs reuse it.

## Where it lives

The site and the database are hosted apart, so new data doesn't need a site deploy.

- **The site** is on Cloudflare Pages at 20khz.app. The `deploy` job in `.github/workflows/ci.yml` builds it and uploads it on every push to main, once the tests pass. It needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets and a Pages project named `20khz`.
- **The database** is in an R2 bucket served at db.20khz.app. The bucket needs a CORS rule that allows GET from `https://20khz.app`. The build points the app there with `VITE_DATABASE_URL`. Without it, as in dev, the app loads `web/public/db`.

## Updating from your own computer

For now I run the update by hand every so often instead of on a server. `scraper/out` stays on my machine, so each run only fetches what's new. Then I upload the result:

```bash
scripts/update-database.sh
```

```bash
DB_REMOTE=r2:20khz-db scripts/publish-database.sh
```

`publish-database.sh` copies the 5 database files, the update log `updates.json` among them, with rclone and marks them `no-cache`, so browsers check for a newer copy every time. `DB_REMOTE` is any rclone remote and bucket, set up once with `rclone config`. Moving to S3 later just means a different remote.

Someone loading the page during the few seconds of an upload could get a new catalog with old curves. That's rare enough to ignore at this pace.

## Daily with GitHub Actions

`.github/workflows/update-database.yml` runs the same update every day on GitHub's runners, then uploads it. It's off until it's set up:

1. Make a private R2 bucket for the scrape, like `20khz-scrape`, and upload `scraper/out` to it from a machine that has it, so the first run doesn't start from nothing:

```bash
tar --zstd -cf scraper-out.tar.zst -C scraper out && rclone copyto scraper-out.tar.zst r2:20khz-scrape/scraper-out.tar.zst
```

2. Make an R2 API token that can read and write both buckets, and add the repo secrets `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ENDPOINT` (`https://<account id>.r2.cloudflarestorage.com`).
3. Add the repo variables `DB_BUCKET` (the public one, like `20khz-db`), `STATE_BUCKET` (`20khz-scrape`) and `DATABASE_UPDATES` set to `on`.

Each run downloads the scrape and the live database's catalog and update log, updates the scrape, packs, adds an entry to the update log for what came in, and uploads the scrape again even if packing failed, so what it fetched isn't lost. `scripts/check-database-size.sh` then refuses a database whose curves file is over 3% smaller than the live one, so a run where every site failed can't replace the live database. Run it by hand from the Actions tab to try it. The scrape is the same either way, with the same rate limits, but it comes from GitHub's servers, which some sites may block.

The sections below are for when this moves to a server.

## Daily with systemd

`/etc/systemd/system/20khz-update.service`:

```ini
[Unit]
Description=Update the 20kHz measurement database
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=twentykhz
WorkingDirectory=/srv/20khz
Environment=SCRAPER_OUT=/srv/20khz-data/scrape
Environment=DB_DEST=/srv/20khz-site/db
ExecStart=/srv/20khz/scripts/update-database.sh
```

`/etc/systemd/system/20khz-update.timer`:

```ini
[Unit]
Description=Update the 20kHz measurement database daily

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
```

Then:

```bash
sudo systemctl enable --now 20khz-update.timer
```

The log is in `journalctl -u 20khz-update`.

## Daily with cron

```cron
17 4 * * * cd /srv/20khz && SCRAPER_OUT=/srv/20khz-data/scrape DB_DEST=/srv/20khz-site/db scripts/update-database.sh >> /var/log/20khz-update.log 2>&1
```

## What an update doesn't catch yet

- A measurement a site changed in place, under the same name. The scraper skips names it already has. Deleting that entry from `manifest.jsonl` makes the next run fetch it again.
- A measurement a site took down. It stays in the database until its entry is removed from `manifest.jsonl`.
- Browsers caching the old files. The server should send the `db/` files with a short cache time or revalidation, since their names don't change.
