# 20kHz data scraper

Collects headphone frequency-response measurements into `scraper/out/`, kept
apart from `web/` and the Rust crates so this and the app rarely touch the same
files. Plain Node, no dependencies (needs Node 20+ for built-in `fetch` and
`crypto`).

## Run it

```bash
cd scraper
node scrape.js squiglink
node scrape.js headphonedatabase
node scrape.js autoeq
node scrape.js local
node scrape.js rtings
node scrape.js all
```

`node scrape.js rtings` gets RTINGS' measurements, which we have their permission to use.
It saves each product's graph file under `out/rtings/<category>/` and turns the current
bench's (B&K 5128) into curves. Their older bench's raw data is exactly what AutoEQ copies,
so the AutoEQ source covers those. It runs at one request a second, stops for the day if
RTINGS keeps refusing, and checks saved graphs again after a week to catch retests.

`all` runs every measurement source. Targets and DFs are a separate run,
`node scrape.js targets`. For a daily update on a server, use
`scripts/update-database.sh`, which runs both and repacks the database (see
`docs/server-update.md`).

Flags:

- `--limit-sites N` only the first N squig.link sites
- `--limit-phones N` only the first N models per site/source
- `--site <username>` one squig.link site, e.g. `--site crinacle`
- `--concurrency N` squig.link databases fetched in parallel (default 6)
- `--local-dir DIR` where the local source looks (default `scraper/local`)

`SCRAPER_OUT=<dir>` writes somewhere other than `scraper/out`.

```bash
node scrape.js squiglink --site crinacle --limit-phones 5
```

## Progress

A full run logs a `[progress]` line every 10 seconds (new, skipped, rate,
elapsed) and writes `out/progress.json`. To check a run without touching it,
from another shell:

```bash
node scrape.js --status
```

That prints how far along it is and a per-source model count, read from the
files the run writes.

## Resuming and updating

Progress is appended to `out/manifest.jsonl` as each model is scraped, so a run
is safe to kill (Ctrl-C saves a clean `manifest.json` on the way out). Rerun the
same command and it skips every model already in the manifest and keeps the
curve files on disk.

This is also how you get an **incremental update** later: keep `out/` around and
rerun. Only models that aren't already in the manifest get fetched, so a refresh
grabs new entries instead of rescraping the whole database. `manifest.json`
groups every curve by source, so you can see exactly what's been collected from
each site.

## Parallelism and rate limiting

The HTTP layer rate-limits per host, so every site has its own independent
limiter. Sources (squiglink, headphonedatabase) run at the same time, and within
squiglink the databases are fetched through a pool (`--concurrency`, default 6).
Because each squig.link site is a different host, running several at once stays
polite: each host still sees one request at a time with its own minimum gap.
That gap grows automatically when a host returns 429/503 (respecting
`Retry-After`) and decays as requests succeed.

## Output

Everything lands under `scraper/out/` (gitignored, it gets large and is
re-fetchable):

```
out/
  curves/<source>/<model>/L.txt   tab-separated frequency<TAB>dB
  curves/<source>/<model>/R.txt
  manifest.json                   one record per curve, with credit
  sites.json                      per-database site info (rig, targets, credit)
```

Each manifest record carries `source`, `measurer`, `rig` + `rigLabel`, `brand`,
`model`, the per-channel point counts, the original `url`, and a `header` with
any provenance from the file (measurement date, source gear, smoothing, step).
The spec wants every curve credited, so nothing ships without it. `fetched` is
when it was first scraped, in seconds since 1970, which the app's Updates screen
lists by day. Records from before it was kept take their curve file's time the
first time the manifest loads.

### Measurement rig

The rig matters for DF compensation later, so the scraper works it out per
database. Sites don't report it in one place, so `lib/rig.js` reads the config's
text fields in priority order (`rig_description`, then `watermark_text`, then
`page_description` / `page_title`) and matches known rig names: IEC 60318-4
(711), B&K 5128, GRAS 43AG / 45CA / 45CC, KEMAR KB501X / KB006X. The registry
also marks some databases as 5128 outright, used as a fallback. Anything we
can't pin down is `"unknown"` rather than a guess. `rigRaw` keeps the exact
string we matched so you can audit it.

Only those named fields are read, never the whole config, so target names like
"∆ 5128DF" can't be mistaken for the rig. hangout.audio serves one config per
rig, so its 711, 5128 and headphone (GRAS 43AG) databases each resolve.

Every rig carries a `rigConfidence`, because the DF step shouldn't trust a guess
as if it were stated:

- `stated` — the site names it (rig_description, watermark, or page text).
- `registry` — the registry types the database "5128" (a native 5128 site like
  earphonesarchive, which is not delta-ready).
- `guess` — a `deltaReady` site with no stated rig. The 5128 badge means a 5128
  conversion is offered, so the native data is not a 5128; it's probably a clone
  IEC-711 (the usual IEM coupler), but neither the site nor the curves confirm
  it. Left as `rig: "unknown"` with the 711 hunch in `rigGuess` /
  `rigGuessLabel` and the conversion in `convertsTo: "bk-5128"`, so the planned
  rig-guesser model can fact-check it later. hbb and pw are this case.
- `none` — unknown, left as `unknown` with no guess.

`rigGuess` is only a hint, never treated as the rig. The empirical 711->5128
delta is large (a treble-rising curve, about +11 dB at 12 kHz measured from
crinacle's same-IEM pairs on both rigs), so a future check can confirm or reject
the 711 guess by testing for that signature.

### Other data captured

- `sites.json`: each database's rig, its `targets` list (DF and reference
  curves like 5128 DF and Harman IE 2019, which feed DF compensation and the
  target library), the `deltaReady` flag, and credit (measurer, base URL).
- Per curve: review score and shop link from the catalog, and the file header
  provenance above.

## Sources

### squig.link network (`squiglink`)

`https://squig.link/squigsites.json` lists every site (125 at last check, 151
databases). Each database has a `data/phone_book.json` catalog, and curves are
plain text at `<site><folder>data/<file> L.txt` (and ` R.txt`). This covers
kuulokenurkka, hbb, earphonesarchive and the rest. A few keep them elsewhere.
Newer configs say where in a `PATH` block (silicagel's `./data/phones`), and
hana edited its graph tool to load from `data/measurements/`. The scraper reads
both, and looks at the graph tool only for a database with phones to fetch.

A few sites block direct file access (graph.hangout.audio) and serve curves
through a `POST /d-c.php` endpoint. The client sends the file path plus a random
key `k`; the server returns the file AES-encrypted with that key, which the
browser then decrypts. So the key is ours to choose and decryption only needs
it (see `lib/aesjson.js`). The endpoint requires a `Referer` from its own tool
page. The scraper tries a direct fetch first and falls back to this per site.

Crinacle (graph.hangout.audio) gave permission to scrape. He couldn't remove
the encryption for one user, so we go through `/d-c.php` as above.

### headphonedatabase.com (`headphonedatabase`)

The homepage is one table; each `<tr>` carries `data-brand`, `data-model` and a
variant id. Curves come from `GET /api/measurements.php?action=data&id=<vid>&channel=<L|R>`,
which returns `{id, channel, points:[[freq, dB], ...]}`. 312 models at last
check. robots.txt asks for a 10 second crawl delay, so a full pass takes about
1.7 hours.

### peqdb.com/studio (`peqdb`)

peqDB ships its whole catalog in two pieces the studio page loads at startup:

- The page HTML embeds `window.__INDEX__`, a tree of
  `category (IE/OE) -> measurer -> model -> variant -> [recordStart, recordCount]`.
- `/data/graph-data.bin` is a flat array of fixed 776-byte curve records. Each
  record is two `float32` (scale, offset) then 384 `int16` samples on a log
  frequency axis from 20 Hz to 20 kHz; a sample `s` decodes as `scale*s - off`
  dB (matching the `un`/`ln` pair in the bundle). A variant's records are all
  left samples then all right samples, which we average into one L and one R.

peqDB is an aggregator: its 25 measurers (Sai, Hangout.Audio, Paul Wasabii,
Hawaii Bad Boy, ...) are the same reviewers behind the squig.link sites,
re-sampled onto one grid, so there's heavy overlap with the squig.link pass. It
doesn't state which coupler each measurer used, so each entry is labeled
`rig: unknown` with the `measurer` kept for cross-referencing later. 13,994
curves across 7,564 models at last check. The 20 MB blob is cached under `out/`
(keyed by its `?v=` content hash) so a resumed run doesn't re-download it.

### AutoEQ (`autoeq`)

AutoEQ's `measurements` folder on GitHub: oratory1990, Innerfidelity, Rtings,
the old Headphone.com data and a dozen squig.link measurers. 6,815 curves at
last check. Rather than thousands of HTTP requests, it keeps a shallow sparse
git clone in `out/repos/autoeq` and fetches it again each run, which takes a
few seconds.

Files sit at `measurements/<measurer>/data/<form>/[<rig>/]<model>.csv`. Each is
one curve with left and right already averaged, stored as channel `avg`. A rig
folder names the rig. Otherwise the measurer's `name_index.tsv` does, per model,
and Innerfidelity and the Headphone.com data don't say. Each measurer, form and
rig folder is its own site. AutoEQ publishes no DF per measurer, so their
curves are raw until someone picks one. Many are copies of curves another
source has, and the packer drops those.

### Your own folders (`local`)

The easy way to add data that isn't on a site the scraper knows. Make a folder
under `scraper/local/` (gitignored) for each measurer or rig:

```
local/jane-5128/source.json
local/jane-5128/Sennheiser HD 600.txt        one curve, L and R averaged
local/jane-5128/Sennheiser HD 650/L.txt      or a folder with L.txt and R.txt
local/jane-5128/Sennheiser HD 650/R.txt
local/jane-5128/targets/5128 DF.txt          targets, including its DF
```

`source.json`:

```json
{ "measurer": "Jane Doe", "url": "https://example.com", "rig": "B&K 5128", "category": "headphones" }
```

Curves can be any `.txt`, `.csv` or `.tsv` with frequency and dB per line. The
model name is the file name, brand first. A target with "DF" or "Diffuse Field"
in its name becomes the folder's DF, and it's merged with a matching built-in or
site DF. Then run `node scrape.js local` and repack.

To add a new website instead, write a module in `sources/` that exports one
function taking `(manifest, options)`, writes curves with `writeCurve`, records
each with `manifest.add`, and returns how many were new. `sources/folder.js`
has the shared pieces. Register it in `RUNNERS` and `ALL_SOURCES` in
`scrape.js`.

## Politeness and permission

- One request at a time per host, with a minimum gap (300 ms for squig.link,
  10 s for headphonedatabase per its robots.txt), and retries with backoff.
- The spec's rule is ask each source before rehosting, credit everything, honor
  takedowns, never take paywalled data. The manifest keeps the credit; getting
  permission per source is a separate step before anything ships in the app.

## Layout

```
scraper/
  scrape.js              CLI entry
  lib/http.js            per-host throttling, retries, shared User-Agent
  lib/parse.js           frequency/value text -> points
  lib/aesjson.js         CryptoJS AES-JSON decrypt (hangout)
  lib/store.js           curve files + manifest
  sources/squiglink.js
  sources/headphonedatabase.js
  sources/peqdb.js       embedded index + binary curve blob
  sources/autoeq.js      AutoEQ's repo through a sparse git clone
  sources/local.js       folders on disk
  sources/folder.js      shared by autoeq and local
```
