#!/usr/bin/env bash
# Uploads the packed measurement database to where the live site loads it from. Run it after
# scripts/update-database.sh. It works with any rclone remote, so R2 now and S3 later are the
# same command. See docs/server-update.md.
#
#   DB_REMOTE=r2:20khz-db scripts/publish-database.sh
#
# Settings:
#   DB_REMOTE   the rclone remote and bucket to upload to (required)
#   DB_DIR      the packed database to upload (default web/public/db)

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source_dir="${DB_DIR:-$repo/web/public/db}"
remote="${DB_REMOTE:?Set DB_REMOTE to the rclone remote and bucket, like r2:20khz-db}"
# The file names never change, so browsers and the CDN have to check for a newer copy each time.
cache_control="no-cache"

if ! command -v rclone > /dev/null; then
  echo "rclone isn't installed. See https://rclone.org/install/" >&2
  exit 1
fi
for file in catalog.json.zst shapes.bin.zst targets.bin curves.bin updates.json; do
  if [ ! -f "$source_dir/$file" ]; then
    echo "$source_dir/$file is missing. Run scripts/update-database.sh first." >&2
    exit 1
  fi
done

rclone copy "$source_dir" "$remote" --checksum --header-upload "Cache-Control: $cache_control" --progress
echo "published $source_dir to $remote"
