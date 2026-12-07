"""Reads the Hearpiece driver responses at the eardrum into data/curves.npz.

The Hearpiece is an in-ear earpiece. Denk and Kollmeier measured its inner driver with a probe
microphone at the eardrum of 25 people and a KEMAR, reinserting it 5 times per ear. Each curve
here is one ear and one insertion, smoothed to 1/12 octave and leveled to its 500 Hz to 1 kHz
mean. The measurements their Known_Data_issues.pdf flags are left out, and so are the ones with
a telephone held to the ear.
"""

import argparse
import re
from pathlib import Path

import numpy as np
import scipy.io

HERE = Path(__file__).parent
RESPONSES = HERE / "data/driver_responses"
OUTPUT = HERE / "data/curves.npz"

SAMPLE_RATE = 44100
FFT_LENGTH = 8192
GRID = np.geomspace(100, 20000, 300)
SMOOTHING_OCTAVES = 1 / 12
LEVEL_FROM_HZ, LEVEL_TO_HZ = 500, 1000
DEVICE = "DV0001"
EARS = ("left", "right")
# The left and right inner drivers, and the eardrum microphones, in each file's M_data.
INNER_DRIVER = {"left": 0, "right": 1}
EARDRUM = {"left": 0, "right": 1}
# From Known_Data_issues.pdf: probe tubes pressed off the eardrum, and a driver 20 dB low.
FLAGGED = {("EN07NS03", 2, "left"), ("HM08CO04", 1, "left"), ("NE06RG13", 4, "left")}
FILE_NAME = re.compile(rf"DriverResponse_(?P<subject>.+)_{DEVICE}_(?P<insertion>\d)\.mat")


def smoothed_db(impulse: np.ndarray) -> np.ndarray:
	"""The impulse response's level on GRID, power-averaged over SMOOTHING_OCTAVES."""
	power = np.abs(np.fft.rfft(impulse, FFT_LENGTH)) ** 2
	frequencies = np.fft.rfftfreq(FFT_LENGTH, 1 / SAMPLE_RATE)
	half = SMOOTHING_OCTAVES / 2
	return np.array([10 * np.log10(power[(frequencies >= f * 2**-half) & (frequencies <= f * 2**half)].mean()) for f in GRID])


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument("--responses", type=Path, default=RESPONSES, help="the unzipped DriverResponses_MAT folder")
	args = parser.parse_args()

	curves, subjects, insertions, ears = [], [], [], []
	for path in sorted(args.responses.glob(f"DriverResponse_*_{DEVICE}_[1-5].mat")):
		match = FILE_NAME.fullmatch(path.name)
		subject, insertion = match["subject"], int(match["insertion"])
		data = scipy.io.loadmat(path)["M_data"]
		for ear in EARS:
			if (subject, insertion, ear) in FLAGGED:
				continue
			curve = smoothed_db(data[:, INNER_DRIVER[ear], EARDRUM[ear]])
			level_band = (GRID >= LEVEL_FROM_HZ) & (GRID <= LEVEL_TO_HZ)
			curves.append(curve - curve[level_band].mean())
			subjects.append(subject)
			insertions.append(insertion)
			ears.append(ear)

	np.savez(OUTPUT, frequencies=GRID, curves=np.array(curves), subjects=np.array(subjects), insertions=np.array(insertions), ears=np.array(ears))
	people = len({subject for subject in subjects if subject != "KEMAR"})
	print(f"{len(curves)} curves from {people} people and a KEMAR, written to {OUTPUT}")


if __name__ == "__main__":
	main()
