"""How far people's ears move an over-ear headphone's peaks and dips up or down in frequency.

Reads data/curves.npz from curves.py. In one-octave bands, finds the shift that best lines each
curve up with the median of every curve from the same headphone unit, with the level in the band
left free, so a fit that changes the level doesn't count as a shift. Each curve is one person,
ear and fit, so the spread covers both whose ear it is and how the headphone sat that time.

Bands run from 2 to 16 kHz. The app holds the first and last values past them.

Writes the spread of those shifts, in octaves, to crates/eq-core/assets/tolerance/ear_shifts.csv.
The web app averages over-ear curves over these shifts, so a sharp peak that lands somewhere else
for most people gets EQ'd as the wider, lower bump most people hear.
"""

from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CURVES = HERE / "data/curves.npz"
ASSET = HERE.parents[1] / "crates/eq-core/assets/tolerance/ear_shifts.csv"

# Below 2 kHz the curves are smooth, so a shift lines up noise and explains little. Past 16 kHz
# ARI's sweep ends and SONICOM's response falls off a cliff that no ear moves.
BAND_CENTERS_HZ = [2000, 2800, 4000, 5600, 8000, 11300]
BAND_HALF_WIDTH_OCTAVES = 0.5
HIGHEST_HZ = 16000
# Low notes are longer than any ear, so ears don't move what a headphone does there. The table
# says so at this frequency, and the app eases from no shift here to the 2 kHz band's.
NO_SHIFT_HZ = 1000
LARGEST_SHIFT_OCTAVES = 0.5
SHIFT_STEP_OCTAVES = 0.01
# The middle half of a normal spread is 1.349 SDs wide. A few curves fit badly at any shift and
# land at the edge, so the SD comes from the middle half instead of every curve.
IQR_PER_SD = 1.349


def robust_sd(values: np.ndarray) -> float:
	lower, upper = np.percentile(values, [25, 75])
	return (upper - lower) / IQR_PER_SD


def band_shifts(curves: np.ndarray, median: np.ndarray, octaves: np.ndarray, band: np.ndarray, shifts: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
	"""Each curve's best shift of the median in the band, its miss there, and its miss unshifted."""
	moved = np.array([np.interp(octaves[band] - shift, octaves, median) for shift in shifts])
	misses = moved[None, :, :] - curves[:, None, band]
	misses = ((misses - misses.mean(axis=2, keepdims=True)) ** 2).mean(axis=2)
	best = misses.argmin(axis=1)
	return shifts[best], misses[np.arange(len(curves)), best], misses[:, len(shifts) // 2]


def main() -> None:
	data = np.load(CURVES)
	frequencies, curves, units, datasets = data["frequencies"], data["curves"], data["units"], data["datasets"]
	ears = np.char.add(np.char.add(data["people"], " "), data["ears"])
	octaves = np.log2(frequencies)
	shifts = np.arange(-LARGEST_SHIFT_OCTAVES, LARGEST_SHIFT_OCTAVES + SHIFT_STEP_OCTAVES / 2, SHIFT_STEP_OCTAVES)

	rows = []
	for center in BAND_CENTERS_HZ:
		band = (np.abs(octaves - np.log2(center)) <= BAND_HALF_WIDTH_OCTAVES) & (frequencies <= HIGHEST_HZ)
		best_shifts = np.empty(len(curves))
		after = np.empty(len(curves))
		before = np.empty(len(curves))
		for unit in np.unique(units):
			mine = units == unit
			best_shifts[mine], after[mine], before[mine] = band_shifts(curves[mine], np.median(curves[mine], axis=0), octaves, band, shifts)
		# How much of the spread is the ear and how much is the fit.
		ear_means = {ear: best_shifts[ears == ear].mean() for ear in np.unique(ears)}
		across_fits = np.array([shift - ear_means[ear] for shift, ear in zip(best_shifts, ears)])
		per_dataset = {dataset: robust_sd(best_shifts[datasets == dataset]) for dataset in np.unique(datasets)}
		rows.append({
			"center": center,
			"sd": robust_sd(best_shifts),
			"explained": 1 - after.sum() / before.sum(),
			"across_ears": robust_sd(np.array(list(ear_means.values()))),
			"across_fits": robust_sd(across_fits),
			"per_dataset": per_dataset,
		})

	people = len(np.unique(data["people"]))
	lines = [
		f"# How far {people} people's ears, refitting the headphones each time, move an over-ear's features from the median, from tools/hptf-spread/shifts.py.",
		"# From SONICOM HpEQ (Imperial College London, CC BY-SA 4.0), ARI Headphones (Austrian Academy of Sciences, CC BY-SA 3.0) and HUTUBS (TU Berlin, CC BY 4.0).",
		"# shift_sd is in octaves. explained is the share of the curves' spread in that band a shift accounts for, blank where no shift is set rather than fit.",
		"frequency,shift_sd,explained",
	]
	lines.append(f"{NO_SHIFT_HZ},0.000,")
	lines += [f"{row['center']},{row['sd']:.3f},{row['explained']:.2f}" for row in rows]
	ASSET.write_text("\n".join(lines) + "\n")
	for row in rows:
		datasets_text = "  ".join(f"{dataset} {sd:.3f}" for dataset, sd in row["per_dataset"].items())
		print(f"{row['center']:>6} Hz  shift sd {row['sd']:.3f} oct  explains {row['explained'] * 100:.0f}%  ears {row['across_ears']:.3f}  fits {row['across_fits']:.3f}  |  {datasets_text}")
	print(f"wrote {ASSET}")


if __name__ == "__main__":
	main()
