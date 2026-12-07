#!/usr/bin/env bash
# Downloads every measured human HRTF set used by spread.py from sofacoustics.org into data/.
# About 2.5 GB. Files already there are skipped.
set -euo pipefail
cd "$(dirname "$0")"

BASE=https://sofacoustics.org/data/database
# database folder, then a regex for the per-person files to take from it
DATABASES=(
	"ari hrtf_nh[0-9]+\.sofa"
	"hutubs pp[0-9]+_HRIRs_measured\.sofa"
	"cipic subject_[0-9]+\.sofa"
	"riec RIEC_hrir_subject_[0-9]+\.sofa"
	"aachen MRT[0-9]+\.sofa"
	"listen%20(hrtf) IRC_[0-9]+_R_44100\.sofa"
	"crossmod%20(hrtf) IRC_[0-9]+_R_44100\.sofa"
	"bili%20(hrtf) IRC_[0-9]+_R_HRIR_96000\.sofa"
)

for entry in "${DATABASES[@]}"; do
	read -r folder pattern <<<"$entry"
	name=$(printf '%s' "$folder" | sed -E 's/%20\(hrtf\)//')
	mkdir -p "data/$name"
	curl -sfL "$BASE/$folder/" | grep -oE "href=\"$pattern\"" | sed -E 's/href="(.*)"/\1/' |
		while read -r file; do
			[ -s "data/$name/$file" ] || echo "$BASE/$folder/$file data/$name/$file"
		done
done | xargs -P 8 -n 2 sh -c 'curl -sfL -o "$1.part" "$0" && mv "$1.part" "$1"'

for folder in data/*/; do echo "$folder $(ls "$folder" | wc -l)"; done
