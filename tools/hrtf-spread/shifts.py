"""How far each ear moves a headphone's features up or down in frequency.

Reads data/curves.csv from spread.py. In one-octave bands, finds the shift that best lines each
ear up with its database's median, and writes the spread of those shifts, in octaves, to
crates/eq-core/assets/tolerance/ear_shifts.csv. A bigger ear puts its resonances lower. The web
app averages the measurement over these shifts, so a sharp peak that lands somewhere else for
most people gets EQ'd as the wider, lower bump most people hear.
"""

import argparse
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.csv"
ASSET = HERE.parents[1] / "crates/eq-core/assets/tolerance/ear_shifts.csv"

BAND_CENTERS_HZ = [500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11300, 16000]
BAND_HALF_WIDTH_OCTAVES = 0.5
LARGEST_SHIFT_OCTAVES = 0.5
SHIFT_STEP_OCTAVES = 0.01
# The middle half of a normal spread is 1.349 SDs wide. A few ears fit badly at any shift and
# land at the edge, so the SD comes from the middle half instead of every ear.
IQR_PER_SD = 1.349


def read_curves(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
	"""The frequencies, one curve per ear, and each ear's database."""
	header = path.open().readline().lstrip("# ").strip().split(",")
	data = np.loadtxt(path, delimiter=",", comments="#")
	databases = np.array([label.split("/")[0] for label in header[1:]])
	return data[:, 0], data[:, 1:].T, databases


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument("--curves", type=Path, default=CURVES, help="data/curves.csv from spread.py")
	args = parser.parse_args()

	frequencies, curves, databases = read_curves(args.curves)
	octaves = np.log2(frequencies)
	shifts = np.arange(-LARGEST_SHIFT_OCTAVES, LARGEST_SHIFT_OCTAVES + SHIFT_STEP_OCTAVES / 2, SHIFT_STEP_OCTAVES)
	no_shift = len(shifts) // 2
	# Each database's median, moved by every shift, so each ear only compares against a table.
	moved_medians = {
		database: np.array([np.interp(octaves - shift, octaves, np.median(curves[databases == database], axis=0)) for shift in shifts])
		for database in np.unique(databases)
	}

	rows = []
	for center in BAND_CENTERS_HZ:
		band = np.abs(octaves - np.log2(center)) <= BAND_HALF_WIDTH_OCTAVES
		best_shifts, before, after = [], 0.0, 0.0
		for curve, database in zip(curves, databases):
			misses = ((moved_medians[database][:, band] - curve[band]) ** 2).mean(axis=1)
			best = int(misses.argmin())
			best_shifts.append(shifts[best])
			before += misses[no_shift]
			after += misses[best]
		lower, upper = np.percentile(best_shifts, [25, 75])
		rows.append((center, (upper - lower) / IQR_PER_SD, 1 - after / before))

	lines = [
		f"# How far {len(curves)} ears move features from their database's median, from tools/hrtf-spread/shifts.py.",
		"# shift_sd is in octaves. explained is the share of the ears' spread in that band a shift accounts for.",
		"frequency,shift_sd,explained",
	]
	lines += [f"{center},{sd:.3f},{explained:.2f}" for center, sd, explained in rows]
	ASSET.write_text("\n".join(lines) + "\n")
	for center, sd, explained in rows:
		print(f"{center:>6} Hz  shift sd {sd:.3f} oct  explains {explained * 100:.0f}%")
	print(f"wrote {ASSET}")


if __name__ == "__main__":
	main()
