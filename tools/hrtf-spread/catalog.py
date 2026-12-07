"""Puts the ear curves spread.py made into the web app's static catalog, for the Headphones workspace.

Writes every ear into one file, web/public/catalog/ears/all.json, so the app can draw them all at
once. The app draws each against the median ear and works out the 10th to 90th percentile band
itself. Then it replaces the ear entries in web/public/catalog/index.json. Only the
databases whose licenses let us share their data go in. Run spread.py first.
"""

import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.csv"
CATALOG = HERE.parents[1] / "web/public/catalog"
EARS = CATALOG / "ears"
PACK_NAME = "all.json"
PACK = EARS / PACK_NAME
ENTRY_PREFIX = "ear-"
SOFA_FOLDER_URL = "https://sofacoustics.org/data/database/{}/"
SEARCH_WORDS = ["hrtf", "ear", "listener", "diffuse field", "blocked canal"]

# Aachen (CC BY-NC-SA) and RIEC (non-profit academic use only) are left out. They still count
# toward the spread, which is a statistic, not their data.
DATABASES = {
	"hutubs": {"name": "HUTUBS", "folder": "hutubs", "credit": "HUTUBS, TU Berlin, CC BY 4.0"},
	"ari": {"name": "ARI", "folder": "ari", "credit": "ARI, Austrian Academy of Sciences, CC BY-SA 3.0"},
	"cipic": {"name": "CIPIC", "folder": "cipic", "credit": "CIPIC, copyright The Regents of the University of California"},
	"listen": {"name": "LISTEN", "folder": "listen%20(hrtf)", "credit": "LISTEN, copyright (c) 2014 - 2017 IRCAM"},
	"bili": {"name": "BiLi", "folder": "bili%20(hrtf)", "credit": "BiLi, copyright (c) 2014 - 2017 IRCAM"},
	"crossmod": {"name": "Crossmod", "folder": "crossmod%20(hrtf)", "credit": "Crossmod, copyright (c) 2014 - 2017 IRCAM"},
}


def subject_name(stem: str) -> str:
	"""A short name for a file's person, like "pp12" or "IRC 1002"."""
	for prefix, suffix in (("subject_", ""), ("IRC_", ""), ("hrtf_", ""), ("pp", "_HRIRs_measured")):
		if stem.startswith(prefix):
			rest = stem[len(prefix):]
			if suffix:
				return "pp" + rest.removesuffix(suffix)
			if prefix == "subject_":
				return f"subject {int(rest)}"
			if prefix == "IRC_":
				return "IRC " + rest.split("_")[0]
			return rest.upper()
	return stem


def ear_entries(frequencies: np.ndarray, labels: list[str], curves: np.ndarray) -> list[dict]:
	"""One entry per shared ear, and the pack that holds their curves."""
	entries, packed = [], []
	for label, curve in zip(labels, curves):
		database, stem, side = label.split("/")
		info = DATABASES.get(database)
		if info is None:
			continue
		subject = subject_name(stem)
		entry_id = f"{ENTRY_PREFIX}{database}-{stem}-{side}"
		packed.append({"id": entry_id, "values": [round(float(value), 1) for value in curve]})
		entries.append({
			"id": entry_id,
			"kind": "ear",
			"name": f"{info['name']} {subject}, {side} ear",
			"keywords": [info["name"], subject, side, *SEARCH_WORDS],
			"source": info["credit"],
			"deviceKind": "over_ear",
			"earPack": PACK_NAME,
			"url": SOFA_FOLDER_URL.format(info["folder"]),
		})
	PACK.write_text(json.dumps({"frequencies": [round(float(f), 1) for f in frequencies], "ears": packed}, separators=(",", ":")))
	return entries


def main() -> None:
	with open(CURVES) as table:
		labels = table.readline().lstrip("# ").strip().split(",")[1:]
	data = np.loadtxt(CURVES, delimiter=",")
	frequencies, curves = data[:, 0], data[:, 1:].T
	entries = ear_entries(frequencies, labels, curves)

	index_path = CATALOG / "index.json"
	index = json.loads(index_path.read_text())
	index["entries"] = [entry for entry in index["entries"] if not entry["id"].startswith(ENTRY_PREFIX)] + entries
	index_path.write_text(json.dumps(index, indent="\t") + "\n")
	print(f"{len(entries)} ears written to {CATALOG}")


if __name__ == "__main__":
	main()
