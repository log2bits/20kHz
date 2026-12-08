"""Puts each person's headphone response into the web app's static catalog.

Reads data/curves.npz from curves.py. Each ear's curve is its fits averaged, minus the median of
every curve from the same headphone unit, so the headphone's own sound drops out and what's left
is how that ear differs from a typical one. Writes every ear into
web/public/catalog/ears/fits.json and replaces the fit entries in web/public/catalog/index.json.
"""

import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.npz"
CATALOG = HERE.parents[1] / "web/public/catalog"
EARS = CATALOG / "ears"
PACK_NAME = "fits.json"
ENTRY_PREFIX = "fit-"
# ARI's low end rolls off by its sweep, and past 16 kHz ARI's sweep ends and SONICOM's response
# falls off a cliff.
LOWEST_HZ, HIGHEST_HZ = 100, 16000
POINTS_PER_OCTAVE = 24
LEVEL_FROM_HZ, LEVEL_TO_HZ = 500, 1000
SEARCH_WORDS = ["headphone", "over-ear", "ear", "listener", "fit", "blocked canal", "hptf"]

DATASETS = {
	"SONICOM": {"credit": "SONICOM HpEQ, Imperial College London, CC BY-SA 4.0", "url": "https://ecosystem.sonicom.eu/databases/17"},
	"ARI": {"credit": "ARI Headphones, Austrian Academy of Sciences, CC BY-SA 3.0", "url": "https://ecosystem.sonicom.eu/databases/66"},
	"HUTUBS": {"credit": "HUTUBS, TU Berlin, CC BY 4.0", "url": "https://doi.org/10.14279/depositonce-8487"},
}


def main() -> None:
	data = np.load(CURVES)
	frequencies, curves = data["frequencies"], data["curves"]
	octaves = np.log2(frequencies)
	octave_count = np.log2(HIGHEST_HZ / LOWEST_HZ)
	shown = np.geomspace(LOWEST_HZ, HIGHEST_HZ, round(octave_count * POINTS_PER_OCTAVE) + 1)
	level_band = (shown >= LEVEL_FROM_HZ) & (shown <= LEVEL_TO_HZ)

	entries, packed = [], []
	for unit in np.unique(data["units"]):
		in_unit = data["units"] == unit
		median = np.median(curves[in_unit], axis=0)
		for person in np.unique(data["people"][in_unit]):
			for ear in ("left", "right"):
				mine = in_unit & (data["people"] == person) & (data["ears"] == ear)
				if not mine.any():
					continue
				difference = np.interp(np.log2(shown), octaves, curves[mine].mean(axis=0) - median)
				difference -= difference[level_band].mean()
				dataset = str(data["datasets"][mine][0])
				headphone = str(data["headphones"][mine][0])
				name = person.removeprefix(f"{dataset} ")
				entry_id = f"{ENTRY_PREFIX}{dataset}-{name}-{headphone.split()[-1]}-{ear}".lower()
				packed.append({"id": entry_id, "values": [round(float(value), 1) for value in difference]})
				entries.append({
					"id": entry_id,
					"kind": "ear",
					"name": f"{dataset} {name}, {ear} ear, {headphone}",
					"keywords": [dataset, name, ear, headphone, *SEARCH_WORDS],
					"source": DATASETS[dataset]["credit"],
					"deviceKind": "over_ear",
					"earPack": PACK_NAME,
					"url": DATASETS[dataset]["url"],
				})

	pack = {"frequencies": [round(float(frequency), 1) for frequency in shown], "ears": packed}
	(EARS / PACK_NAME).write_text(json.dumps(pack, separators=(",", ":")))

	index_path = CATALOG / "index.json"
	index = json.loads(index_path.read_text())
	index["entries"] = [entry for entry in index["entries"] if not entry["id"].startswith(ENTRY_PREFIX)] + entries
	index_path.write_text(json.dumps(index, indent="\t") + "\n")
	print(f"{len(entries)} ears written to {EARS / PACK_NAME}, {(EARS / PACK_NAME).stat().st_size // 1024} KB")


if __name__ == "__main__":
	main()
