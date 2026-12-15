#!/usr/bin/env bash
# Pulls what lives in R2 and not in git: the packed database and the test tracks into web/public,
# and the scrape into scraper/out. rclone only downloads what changed. The old database and scrape
# stay as .previous, like scripts/update-database.sh leaves them. See docs/server-update.md.
#
#   scripts/pull-data.sh
#
# Settings, all optional:
#   DB_REMOTE      the database bucket (default r2:20khz-db)
#   SCRAPE_REMOTE  the scrape archive (default r2:20khz-scrape/scraper-out.tar.zst)

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
db_remote="${DB_REMOTE:-r2:20khz-db}"
scrape_remote="${SCRAPE_REMOTE:-r2:20khz-scrape/scraper-out.tar.zst}"
public="$repo/web/public"
scrape_archive="$repo/scraper/scraper-out.tar.zst"
scrape_out="$repo/scraper/out"
# Holds the archive's size and date when it was last unpacked, so an unchanged one isn't unpacked again.
unpacked_stamp="$scrape_out/.unpacked-from"

if ! command -v rclone > /dev/null; then
  echo "rclone isn't installed. See https://rclone.org/install/" >&2
  exit 1
fi

echo "database"
if [ -d "$public/db" ]; then
  rm -rf "$public/db.previous"
  cp -a "$public/db" "$public/db.previous"
fi
rclone copy "$db_remote" "$public/db" --exclude "music/**" --checksum

echo "test tracks"
rclone copy "$db_remote/music" "$public/music" --checksum

echo "scrape"
rclone copyto "$scrape_remote" "$scrape_archive" --progress
archive_stamp="$(stat -c '%s %Y' "$scrape_archive")"
if [ "$(cat "$unpacked_stamp" 2> /dev/null)" = "$archive_stamp" ]; then
  echo "scrape is already unpacked"
else
  rm -rf "$scrape_out.previous" "$scrape_out.next"
  mkdir -p "$scrape_out.next"
  tar --zstd -xf "$scrape_archive" -C "$scrape_out.next" --strip-components 1
  if [ -d "$scrape_out" ]; then mv "$scrape_out" "$scrape_out.previous"; fi
  mv "$scrape_out.next" "$scrape_out"
  echo "$archive_stamp" > "$unpacked_stamp"
fi

echo "pulled into $public and $scrape_out"
