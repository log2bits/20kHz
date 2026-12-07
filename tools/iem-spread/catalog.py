"""Puts each person's in-ear response into the web app's static catalog, for the In-ear workspace.

Reads data/curves.npz from curves.py. Each ear's curve is its eardrum response averaged over its
insertions, minus the KEMAR's, so it shows how that ear hears an in-ear differently from a
measurement rig. Writes every ear into web/public/catalog/ears/canals.json, plus the median ear as
a text file, and replaces the canal entries in web/public/catalog/index.json.
"""

import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.npz"
CATALOG = HERE.parents[1] / "web/public/catalog"
EARS = CATALOG / "ears"
PACK_NAME = "canals.json"
MEDIAN_FILE = "ears/canal-median.txt"
ENTRY_PREFIX = "canal-"
# Past 16 kHz a probe tube's distance from the eardrum matters more than the ear.
LOWEST_HZ, HIGHEST_HZ = 100, 16000
LEVEL_FROM_HZ, LEVEL_TO_HZ = 500, 1000
CREDIT = "Hearpiece database, F. Denk and B. Kollmeier, University of Oldenburg, CC BY-SA 4.0"
URL = "https://zenodo.org/records/4280526"
SEARCH_WORDS = ["in-ear", "iem", "ear canal", "eardrum", "insertion", "hearpiece"]


def leveled(curve: np.ndarray, frequencies: np.ndarray) -> np.ndarray:
	return curve - curve[(frequencies >= LEVEL_FROM_HZ) & (frequencies <= LEVEL_TO_HZ)].mean()


def main() -> None:
	data = np.load(CURVES)
	frequencies, curves = data["frequencies"], data["curves"]
	subjects, ears = data["subjects"], data["ears"]
	kemar = curves[subjects == "KEMAR"].mean(axis=0)
	shown = (frequencies >= LOWEST_HZ) & (frequencies <= HIGHEST_HZ)

	entries, packed, people_curves = [], [], []
	for subject in sorted(set(subjects) - {"KEMAR"}):
		for ear in ("left", "right"):
			mine = (subjects == subject) & (ears == ear)
			if not mine.any():
				continue
			curve = leveled(curves[mine].mean(axis=0) - kemar, frequencies)[shown]
			people_curves.append(curve)
			entry_id = f"{ENTRY_PREFIX}{subject.lower()}-{ear}"
			packed.append({"id": entry_id, "values": [round(float(value), 1) for value in curve]})
			entries.append({
				"id": entry_id,
				"kind": "ear",
				"name": f"Hearpiece {subject}, {ear} ear",
				"keywords": [subject, ear, *SEARCH_WORDS],
				"source": CREDIT,
				"deviceKind": "iem",
				"earPack": PACK_NAME,
				"url": URL,
			})

	median = np.median(people_curves, axis=0)
	(CATALOG / MEDIAN_FILE).write_text("".join(f"{f:.1f} {v:.2f}\n" for f, v in zip(frequencies[shown], median)))
	median_entry = {
		"id": f"{ENTRY_PREFIX}median",
		"kind": "ear",
		"name": "Median ear canal",
		"keywords": ["median", "average", *SEARCH_WORDS],
		"source": f"{len(people_curves)} ears, {CREDIT}",
		"deviceKind": "iem",
		"files": [MEDIAN_FILE],
	}
	pack = {"frequencies": [round(float(f), 1) for f in frequencies[shown]], "ears": packed}
	(EARS / PACK_NAME).write_text(json.dumps(pack, separators=(",", ":")))

	index_path = CATALOG / "index.json"
	index = json.loads(index_path.read_text())
	index["entries"] = [entry for entry in index["entries"] if not entry["id"].startswith(ENTRY_PREFIX)] + [median_entry, *entries]
	index_path.write_text(json.dumps(index, indent="\t") + "\n")
	print(f"{len(entries)} ears and their median written to {CATALOG}")


if __name__ == "__main__":
	main()
