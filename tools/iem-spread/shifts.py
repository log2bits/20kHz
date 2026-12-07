"""How far each ear and each insertion moves an in-ear's peaks and dips up or down in frequency.

Reads data/curves.npz from curves.py. In one-octave bands, finds the shift that best lines each
person's curve up with the people's median, with the level in the band left free, so a seal that
changes the level doesn't count as a shift. Writes the spread of those shifts, in octaves, to
crates/eq-core/assets/tolerance/iem_ear_shifts.csv. The web app averages in-ear curves over these
shifts, the way it averages over-ear curves over ear_shifts.csv.

Below 2 kHz the median has no sharp features to line up, so a shift explains little there and
the bands start at 2 kHz.
"""

from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.npz"
ASSET = HERE.parents[1] / "crates/eq-core/assets/tolerance/iem_ear_shifts.csv"

BAND_CENTERS_HZ = [2000, 2800, 4000, 5600, 8000, 11300, 16000]
BAND_HALF_WIDTH_OCTAVES = 0.5
LARGEST_SHIFT_OCTAVES = 0.5
SHIFT_STEP_OCTAVES = 0.01
# The middle half of a normal spread is 1.349 SDs wide. A few curves fit badly at any shift and
# land at the edge, so the SD comes from the middle half instead of every curve.
IQR_PER_SD = 1.349


def main() -> None:
	data = np.load(CURVES)
	people = data["subjects"] != "KEMAR"
	frequencies, curves = data["frequencies"], data["curves"][people]
	ears = [f"{subject} {ear}" for subject, ear in zip(data["subjects"][people], data["ears"][people])]
	octaves = np.log2(frequencies)
	median = np.median(curves, axis=0)
	shifts = np.arange(-LARGEST_SHIFT_OCTAVES, LARGEST_SHIFT_OCTAVES + SHIFT_STEP_OCTAVES / 2, SHIFT_STEP_OCTAVES)
	moved_medians = np.array([np.interp(octaves - shift, octaves, median) for shift in shifts])
	no_shift = len(shifts) // 2

	rows = []
	for center in BAND_CENTERS_HZ:
		band = np.abs(octaves - np.log2(center)) <= BAND_HALF_WIDTH_OCTAVES
		misses = moved_medians[None, :, band] - curves[:, None, band]
		misses = ((misses - misses.mean(axis=2, keepdims=True)) ** 2).mean(axis=2)
		best = misses.argmin(axis=1)
		best_shifts = shifts[best]
		lower, upper = np.percentile(best_shifts, [25, 75])
		explained = 1 - misses[np.arange(len(curves)), best].sum() / misses[:, no_shift].sum()
		# How much of the spread is the person and how much is the insertion.
		ear_means = {ear: best_shifts[[each == ear for each in ears]].mean() for ear in set(ears)}
		across_ears = np.std(list(ear_means.values()))
		across_insertions = np.std([shift - ear_means[ear] for shift, ear in zip(best_shifts, ears)])
		rows.append((center, (upper - lower) / IQR_PER_SD, explained, across_ears, across_insertions))

	lines = [
		f"# How far {len(set(ears))} ears, reinserted up to 5 times, move an in-ear's features from their median, from tools/iem-spread/shifts.py.",
		"# From the Hearpiece database by F. Denk and B. Kollmeier, University of Oldenburg, CC BY-SA 4.0, and shared under the same license.",
		"# shift_sd is in octaves. explained is the share of the curves' spread in that band a shift accounts for.",
		"frequency,shift_sd,explained",
	]
	lines += [f"{center},{sd:.3f},{explained:.2f}" for center, sd, explained, _, _ in rows]
	ASSET.write_text("\n".join(lines) + "\n")
	for center, sd, explained, across_ears, across_insertions in rows:
		print(f"{center:>6} Hz  shift sd {sd:.3f} oct  explains {explained * 100:.0f}%  (sd across ears {across_ears:.3f}, across insertions {across_insertions:.3f})")
	print(f"wrote {ASSET}")


if __name__ == "__main__":
	main()
