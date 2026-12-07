#!/usr/bin/env bash
# Downloads the Hearpiece database's driver responses (Denk and Kollmeier, CC BY-SA 4.0) from
# Zenodo into data/: the earpiece's speaker measured at the eardrum of 25 people and a KEMAR,
# five insertions each. About 69 MB. Files already there are skipped.
set -euo pipefail
cd "$(dirname "$0")"

RECORD=https://zenodo.org/records/4280526/files
FILES=(DriverResponses_MAT.zip Documentation.pdf Known_Data_issues.pdf Subjects_data.pdf c_subjects.mat)

mkdir -p data
for file in "${FILES[@]}"; do
	[ -s "data/$file" ] && continue
	curl -sfL -o "data/$file.part" "$RECORD/$file?download=1"
	mv "data/$file.part" "data/$file"
	# Zenodo asks crawlers to wait 10 seconds between requests.
	sleep 10
done
(cd data && unzip -qn DriverResponses_MAT.zip -d driver_responses)
ls -la data
