# Keeping the database up to date on a server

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

## Daily with systemd

`/etc/systemd/system/eq-studio-update.service`:

```ini
[Unit]
Description=Update the EQ Studio measurement database
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=eqstudio
WorkingDirectory=/srv/eq-studio
Environment=SCRAPER_OUT=/srv/eq-studio-data/scrape
Environment=DB_DEST=/srv/eq-studio-site/db
ExecStart=/srv/eq-studio/scripts/update-database.sh
```

`/etc/systemd/system/eq-studio-update.timer`:

```ini
[Unit]
Description=Update the EQ Studio measurement database daily

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
```

Then:

```bash
sudo systemctl enable --now eq-studio-update.timer
```

The log is in `journalctl -u eq-studio-update`.

## Daily with cron

```cron
17 4 * * * cd /srv/eq-studio && SCRAPER_OUT=/srv/eq-studio-data/scrape DB_DEST=/srv/eq-studio-site/db scripts/update-database.sh >> /var/log/eq-studio-update.log 2>&1
```

## What an update doesn't catch yet

- A measurement a site changed in place, under the same name. The scraper skips names it already has. Deleting that entry from `manifest.jsonl` makes the next run fetch it again.
- A measurement a site took down. It stays in the database until its entry is removed from `manifest.jsonl`.
- Browsers caching the old files. The server should send the `db/` files with a short cache time or revalidation, since their names don't change.
