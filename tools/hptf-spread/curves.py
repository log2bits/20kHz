"""Reads headphone measurements on people's ears into data/curves.npz.

Each dataset put one headphone on many people, with a microphone in the blocked ear canal, and
took it off and put it back between measurements:

- SONICOM HpEQ: Sennheiser HD 650 on 364 people, 5 fits each.
- ARI Headphones: an open over-ear, usually the Sennheiser HD 580, on 188 people, 5 or 10 fits.
- HUTUBS: Sennheiser HD 650 on 64 people and HD 800S on 96, 10 fits each. The HD 800S came in
  two batches of people, each with its own unit.

Each curve is one person, ear and fit, smoothed to 1/12 octave and leveled to its 500 Hz to
1 kHz mean. A few ARI people also wore other headphones, one or two people per model, which is
too few to compare, so only each dataset's main headphone is read.
"""

import re
from pathlib import Path

import h5py
import numpy as np

HERE = Path(__file__).parent
DATA = HERE / "data"
OUTPUT = DATA / "curves.npz"

GRID = np.geomspace(50, 20000, 400)
SMOOTHING_OCTAVES = 1 / 12
# Long enough that a 1/12 octave band at 50 Hz still holds a few bins at 96 kHz.
FFT_LENGTH = 2**17
LEVEL_FROM_HZ, LEVEL_TO_HZ = 500, 1000
EARS = ("left", "right")

# Each dataset's folder, the files to read, and which headphone each file holds.
SONICOM_FILE = re.compile(r"(?P<person>P\d+)_headphoneEQ\.sofa")
ARI_FILE = re.compile(r"hpir_(?P<person>nh\d+)\.sofa")
HUTUBS_FILE = re.compile(r"(?P<person>pp\d+)_HpIRS_(?P<headphone>HD650|HD800S)_batch(?P<batch>\w)\.sofa", re.IGNORECASE)
HUTUBS_HEADPHONES = {"HD650": "Sennheiser HD 650", "HD800S": "Sennheiser HD 800S"}


def smoothed_db(impulse: np.ndarray, sample_rate: float) -> np.ndarray:
	"""The impulse response's level on GRID, power-averaged over SMOOTHING_OCTAVES."""
	power = np.abs(np.fft.rfft(impulse, FFT_LENGTH)) ** 2
	frequencies = np.fft.rfftfreq(FFT_LENGTH, 1 / sample_rate)
	cumulative = np.concatenate([[0.0], np.cumsum(power)])
	half = SMOOTHING_OCTAVES / 2
	low = np.searchsorted(frequencies, GRID * 2**-half)
	high = np.searchsorted(frequencies, GRID * 2**half, side="right")
	return 10 * np.log10((cumulative[high] - cumulative[low]) / (high - low))


def leveled(curve: np.ndarray) -> np.ndarray:
	return curve - curve[(GRID >= LEVEL_FROM_HZ) & (GRID <= LEVEL_TO_HZ)].mean()


def measurements():
	"""Every (dataset, person, headphone, unit, path) to read. A unit is one physical headphone,
	as far as the dataset says. HUTUBS measured two batches of people, each with its own HD 800S."""
	for path in sorted((DATA / "sonicom").glob("*.sofa")):
		if match := SONICOM_FILE.fullmatch(path.name):
			yield "SONICOM", match["person"], "Sennheiser HD 650", "SONICOM HD 650", path
	for path in sorted((DATA / "ari").glob("*.sofa")):
		if match := ARI_FILE.fullmatch(path.name):
			yield "ARI", match["person"].upper(), "Sennheiser HD 580", "ARI HD 580", path
	for path in sorted((DATA / "hutubs").rglob("*.sofa")):
		if match := HUTUBS_FILE.fullmatch(path.name):
			headphone = HUTUBS_HEADPHONES[match["headphone"].upper()]
			yield "HUTUBS", match["person"], headphone, f"HUTUBS {headphone} batch {match['batch'].upper()}", path


def main() -> None:
	columns = {name: [] for name in ("curves", "datasets", "people", "headphones", "units", "ears", "fits")}
	for dataset, person, headphone, unit, path in measurements():
		with h5py.File(path) as sofa:
			impulses = sofa["Data.IR"][:]
			sample_rate = float(sofa["Data.SamplingRate"][0])
		for fit, both_ears in enumerate(impulses):
			for ear, impulse in zip(EARS, both_ears):
				if not np.any(impulse):
					continue
				columns["curves"].append(leveled(smoothed_db(impulse, sample_rate)))
				columns["datasets"].append(dataset)
				columns["people"].append(f"{dataset} {person}")
				columns["headphones"].append(headphone)
				columns["units"].append(unit)
				columns["ears"].append(ear)
				columns["fits"].append(fit)

	np.savez(OUTPUT, frequencies=GRID, **{name: np.array(values) for name, values in columns.items()})
	for dataset in sorted(set(columns["datasets"])):
		mine = [index for index, each in enumerate(columns["datasets"]) if each == dataset]
		people = {columns["people"][index] for index in mine}
		print(f"{dataset}: {len(mine)} curves from {len(people)} people")
	print(f"wrote {OUTPUT}")


if __name__ == "__main__":
	main()
