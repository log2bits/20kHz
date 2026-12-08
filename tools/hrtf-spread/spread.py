"""How much diffuse-field ear responses differ between people.

Reads every SOFA file under data/, turns each ear into a diffuse-field response, normalizes it
around 1 kHz, and writes every ear's curve to data/curves.csv for catalog.py, and a plot if asked.
"""

import argparse
import sys
from pathlib import Path

import h5py
import numpy as np

HERE = Path(__file__).parent
DATA = HERE / "data"
CURVES = DATA / "curves.csv"

# Every database covers this band. Below -30 most have nothing, and averaging the same band
# everywhere keeps one database's floor or ceiling from looking like a different ear.
ELEVATION_RANGE_DEGREES = (-30.0, 80.0)
ELEVATION_BAND_DEGREES = 10.0
AZIMUTH_BINS_AT_EQUATOR = 36

FFT_LENGTH = 8192
OUTPUT_MIN_HZ = 500.0
OUTPUT_MAX_HZ = 18000.0
OUTPUT_POINTS = 256
SMOOTHING_OCTAVES = 1 / 6
NORMALIZE_RANGE_HZ = (500.0, 1000.0)
PERCENTILES = (5, 10, 25, 50, 75, 90, 95)


def spherical_positions(file: h5py.File) -> np.ndarray:
	"""Azimuth and elevation in degrees, one row per measured direction."""
	positions = np.asarray(file["SourcePosition"], dtype=float)
	kind = file["SourcePosition"].attrs.get("Type", b"spherical")
	if isinstance(kind, bytes):
		kind = kind.decode()
	if kind.lower().startswith("cartesian"):
		x, y, z = positions.T
		azimuth = np.degrees(np.arctan2(y, x))
		elevation = np.degrees(np.arctan2(z, np.hypot(x, y)))
		return np.column_stack([azimuth, elevation])
	return positions[:, :2]


def direction_bins(azimuth: np.ndarray, elevation: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
	"""Equal-area-ish bins over the elevation range. Returns each direction's bin id and each
	bin's solid-angle weight, so uneven grids still average like a sphere band."""
	low, high = ELEVATION_RANGE_DEGREES
	band = np.floor((elevation - low) / ELEVATION_BAND_DEGREES).astype(int)
	band_count = int(np.ceil((high - low) / ELEVATION_BAND_DEGREES)) + 1
	band = np.clip(band, 0, band_count - 1)
	band_centers = np.radians(low + (np.arange(band_count) + 0.5) * ELEVATION_BAND_DEGREES)
	azimuth_bins = np.maximum(1, np.round(AZIMUTH_BINS_AT_EQUATOR * np.cos(band_centers))).astype(int)
	azimuth_index = np.floor((azimuth % 360) / 360 * azimuth_bins[band]).astype(int)
	bin_id = band * AZIMUTH_BINS_AT_EQUATOR + azimuth_index
	bin_weight = np.cos(band_centers) / azimuth_bins
	weight_of_id = {b: bin_weight[b // AZIMUTH_BINS_AT_EQUATOR] for b in np.unique(bin_id)}
	return bin_id, weight_of_id


def diffuse_field_power(path: Path) -> tuple[np.ndarray, np.ndarray]:
	"""Frequencies and each ear's diffuse-field power, shape (ears, frequencies)."""
	with h5py.File(path, "r") as file:
		impulses = np.asarray(file["Data.IR"], dtype=float)
		sample_rate = float(np.asarray(file["Data.SamplingRate"]).ravel()[0])
		directions = spherical_positions(file)
	azimuth, elevation = directions.T
	low, high = ELEVATION_RANGE_DEGREES
	keep = (elevation >= low) & (elevation <= high)
	impulses, azimuth, elevation = impulses[keep], azimuth[keep], elevation[keep]

	power = np.abs(np.fft.rfft(impulses, n=FFT_LENGTH, axis=-1)) ** 2
	frequencies = np.fft.rfftfreq(FFT_LENGTH, 1 / sample_rate)
	bin_id, weight_of_id = direction_bins(azimuth, elevation)
	total = np.zeros(power.shape[1:])
	weight_sum = 0.0
	for direction_bin, weight in weight_of_id.items():
		total += weight * power[bin_id == direction_bin].mean(axis=0)
		weight_sum += weight
	return frequencies, total / weight_sum


def smoothed_db(frequencies: np.ndarray, power: np.ndarray, grid: np.ndarray) -> np.ndarray:
	"""Gaussian fractional-octave smoothing in power, sampled on the output grid, in dB."""
	usable = frequencies > 0
	log_frequencies = np.log2(frequencies[usable])
	power = power[usable]
	sigma = SMOOTHING_OCTAVES / 2
	result = np.empty(len(grid))
	for i, center in enumerate(np.log2(grid)):
		near = np.abs(log_frequencies - center) < 3 * sigma
		weights = np.exp(-0.5 * ((log_frequencies[near] - center) / sigma) ** 2) * frequencies[usable][near]
		result[i] = 10 * np.log10(np.sum(weights * power[near]) / np.sum(weights))
	return result


def ear_curves() -> tuple[np.ndarray, list[str], np.ndarray]:
	grid = np.geomspace(OUTPUT_MIN_HZ, OUTPUT_MAX_HZ, OUTPUT_POINTS)
	normalize = (grid >= NORMALIZE_RANGE_HZ[0]) & (grid <= NORMALIZE_RANGE_HZ[1])
	labels, curves = [], []
	for path in sorted(DATA.glob("*/*.sofa")):
		try:
			frequencies, power = diffuse_field_power(path)
		except Exception as error:
			print(f"skipping {path}: {error}", file=sys.stderr)
			continue
		for ear, side in enumerate(("left", "right")):
			curve = smoothed_db(frequencies, power[ear], grid)
			curves.append(curve - curve[normalize].mean())
			labels.append(f"{path.parent.name}/{path.stem}/{side}")
	return grid, labels, np.array(curves)


def plot(grid: np.ndarray, labels: list[str], curves: np.ndarray, out: Path) -> None:
	import matplotlib

	matplotlib.use("Agg")
	import matplotlib.pyplot as plt

	databases = sorted({label.split("/")[0] for label in labels})
	figure, (spaghetti, by_database) = plt.subplots(2, 1, figsize=(12, 10), facecolor="#111")
	for axes in (spaghetti, by_database):
		axes.set_facecolor("#111")
		axes.set_xscale("log")
		axes.set_xlim(OUTPUT_MIN_HZ, OUTPUT_MAX_HZ)
		axes.set_ylim(-20, 20)
		axes.grid(True, which="both", color="#333", linewidth=0.5)
		axes.tick_params(colors="#ccc")
		for spine in axes.spines.values():
			spine.set_color("#444")
	colors = plt.cm.hsv(np.random.default_rng(1).random(len(curves)))
	for curve, color in zip(curves, colors):
		spaghetti.plot(grid, curve, color=color, linewidth=0.4, alpha=0.6)
	stats = np.percentile(curves, PERCENTILES, axis=0)
	for row, style in ((1, "--"), (3, "-"), (5, "--")):
		spaghetti.plot(grid, stats[row], color="white", linestyle=style, linewidth=1.2)
	spaghetti.set_title(f"{len(curves)} ears, median and 10th/90th percentiles", color="#ccc")
	for database in databases:
		rows = [i for i, label in enumerate(labels) if label.startswith(database + "/")]
		by_database.plot(grid, np.median(curves[rows], axis=0), linewidth=1.5, label=f"{database} ({len(rows)})")
	by_database.legend(facecolor="#222", labelcolor="#ccc", edgecolor="#444")
	by_database.set_title("Median per database", color="#ccc")
	figure.tight_layout()
	figure.savefig(out, dpi=110)


def main() -> None:
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument("--plot", type=Path, help="where to save a PNG of every curve")
	arguments = parser.parse_args()

	grid, labels, curves = ear_curves()
	databases = sorted({label.split("/")[0] for label in labels})
	np.savetxt(CURVES, np.column_stack([grid, curves.T]), delimiter=",", header="frequency," + ",".join(labels), fmt="%.3f")
	print(f"{len(curves)} ears from {len(databases)} databases, written to {CURVES}")
	if arguments.plot:
		plot(grid, labels, curves, arguments.plot)


if __name__ == "__main__":
	main()
