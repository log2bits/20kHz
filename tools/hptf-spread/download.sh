#!/usr/bin/env bash
# Downloads headphone measurements on real people's ears into data/. About 235 MB. Files already
# there are skipped.
#   SONICOM HpEQ: Sennheiser HD 650 on 367 people, about 114 MB of SOFA files.
#   ARI Headphones: mostly Sennheiser HD 580 on 188 people, about 32 MB of SOFA files.
#   HUTUBS: Sennheiser HD 650 and HD 800S on up to 96 people, HpIRs.zip, 89 MB.
set -euo pipefail
cd "$(dirname "$0")"

ECOSYSTEM=https://ecosystem.sonicom.eu/databases
HUTUBS_HPIRS=https://depositonce.tu-berlin.de/bitstreams/dd702da5-4c68-4898-a64d-80772f890002/download

# Every SOFA file listed in a SONICOM Ecosystem database, as "url destination" lines.
ecosystem_files() {
	local database=$1 folder=$2
	mkdir -p "data/$folder"
	curl -sfL "$ECOSYSTEM/$database/download?type=json" | python3 -I -c '
import json, sys
folder = sys.argv[1]
for item in json.load(sys.stdin)["data"]:
	if item["Datafile Name"].endswith(".sofa"):
		print(item["Datafile URL"], "data/" + folder + "/" + item["Datafile Name"])
' "$folder"
}

{
	ecosystem_files 17 sonicom
	ecosystem_files 66 ari
} | while read -r url file; do
	[ -s "$file" ] || echo "$url $file"
done | xargs -P 4 -n 2 sh -c 'curl -sfL -o "$1.part" "$0" && mv "$1.part" "$1"'

mkdir -p data/hutubs
if [ ! -s data/hutubs/HpIRs.zip ]; then
	curl -sfL -o data/hutubs/HpIRs.zip.part "$HUTUBS_HPIRS" && mv data/hutubs/HpIRs.zip.part data/hutubs/HpIRs.zip
fi
unzip -qo data/hutubs/HpIRs.zip -d data/hutubs

for folder in data/*/; do echo "$folder $(find "$folder" -name '*.sofa' | wc -l) sofa files"; done
