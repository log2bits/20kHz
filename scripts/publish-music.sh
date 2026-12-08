#!/usr/bin/env bash
# Uploads the test tracks and their tracks.json to where the live site streams them from. Run
# scripts/index-music.mjs first. Like the database, it works with any rclone remote.
#
#   MUSIC_REMOTE=r2:20khz-db/music scripts/publish-music.sh
#
# Settings:
#   MUSIC_REMOTE  the rclone remote, bucket and folder to upload to (required)
#   MUSIC_DIR     the tracks to upload (default web/public/music)

set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source_dir="${MUSIC_DIR:-$repo/web/public/music}"
remote="${MUSIC_REMOTE:?Set MUSIC_REMOTE to the rclone remote, bucket and folder, like r2:20khz-db/music}"

if ! command -v rclone > /dev/null; then
  echo "rclone isn't installed. See https://rclone.org/install/" >&2
  exit 1
fi
if [ ! -f "$source_dir/tracks.json" ]; then
  echo "$source_dir/tracks.json is missing. Run node scripts/index-music.mjs first." >&2
  exit 1
fi

# Tracks never change once uploaded, so they cache for a year. The list is checked each time.
rclone copy "$source_dir" "$remote" --checksum --exclude tracks.json --header-upload "Cache-Control: public, max-age=31536000, immutable" --progress
rclone copy "$source_dir/tracks.json" "$remote" --checksum --header-upload "Cache-Control: no-cache"
echo "published $source_dir to $remote"
