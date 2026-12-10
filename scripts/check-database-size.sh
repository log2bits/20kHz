#!/usr/bin/env bash
# Refuses a new database that's much smaller than the live one, so a scrape that went wrong,
# like every site failing at once, can't replace the live database with a near-empty one.
#
#   scripts/check-database-size.sh <live dir> <new dir>
#
# The curves file grows with every measurement, so it's what's compared.

set -euo pipefail

live="${1:?the folder of the live database}"
new="${2:?the folder of the new database}"
# The new one may be this much smaller, for measurements merged or dropped as copies.
shrink_allowed_percent=3

if [ ! -f "$live/curves.bin" ]; then
  echo "no live database to compare against, so the new one goes up"
  exit 0
fi
live_bytes="$(stat -c %s "$live/curves.bin")"
new_bytes="$(stat -c %s "$new/curves.bin")"
smallest=$(( live_bytes * (100 - shrink_allowed_percent) / 100 ))
if [ "$new_bytes" -lt "$smallest" ]; then
  echo "the new curves file is $new_bytes bytes, under $smallest, $shrink_allowed_percent% less than the live $live_bytes. Not publishing." >&2
  exit 1
fi
echo "the new curves file is $new_bytes bytes against the live $live_bytes"
