#!/usr/bin/env bash
# Brings the measurement database up to date: scrapes every source for curves,
# targets and DFs it doesn't have yet, packs a new database next to the live
# one, and swaps it in only when packing worked. Meant for a daily timer on a
# server. See docs/server-update.md.
#
#   scripts/update-database.sh
#
# Settings, all optional:
#   SCRAPER_OUT   where scraped data lives (default scraper/out)
#   DB_DEST       the folder the app serves the database from (default web/public/db)
#   LOCAL_DIR     extra measurement folders for the local source (default scraper/local)
#   PREVIOUS_DB   the database this update replaces, for the update log (default DB_DEST)

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export SCRAPER_OUT="${SCRAPER_OUT:-$repo/scraper/out}"
dest="${DB_DEST:-$repo/web/public/db}"
local_dir="${LOCAL_DIR:-$repo/scraper/local}"
previous_db="${PREVIOUS_DB:-$dest}"
next="$dest.next"
previous="$dest.previous"
lock="$SCRAPER_OUT/update.lock"

mkdir -p "$SCRAPER_OUT"
# One run at a time, in case a slow scrape is still going when the timer fires.
exec 9>"$lock"
if ! flock --nonblock 9; then
  echo "another update is running, skipping this one"
  exit 0
fi

started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "update started $started"

# The packer compiles while the scrape waits on the network.
(cd "$repo" && cargo build --quiet --release -p eq-db-pack) &
packer_build=$!

cd "$repo/scraper"
# Measurements first. Each source only fetches models it doesn't have, and a
# source that fails doesn't stop the others.
node scrape.js all --local-dir "$local_dir"
# Targets and DFs are small, so they're fetched in full every time.
node scrape.js targets

cd "$repo"
wait "$packer_build"
rm -rf "$next"
target/release/eq-db-pack --scrape "$SCRAPER_OUT" --dest "$next" --previous "$previous_db"

# Swap the new database in. The old one stays as .previous until the next run.
rm -rf "$previous"
if [ -d "$dest" ]; then mv "$dest" "$previous"; fi
mv "$next" "$dest"
echo "update finished, database in $dest (started $started)"
