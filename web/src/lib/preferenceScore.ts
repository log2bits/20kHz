// How well a curve fits preference bounds, from 0 to 100. At each frequency, how far the curve
// sits from the middle of the bounds is counted in half-widths of the bounds there: 0 on the
// middle, 1 on an edge. So the narrow parts, where listeners agree most, count for more. The
// curve is shifted to the volume that fits best, since anyone can turn it up or down, and only
// a curve on the exact middle scores 100.

/** Past these, measurements are too unreliable to judge by. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 16000;
/** Where the bounds pinch tighter than this, a stray tenth of a dB would swamp the score. */
const MIN_HALF_WIDTH_DB = 1;
/** An RMS this many half-widths from the middle scores 0, so a curve that sits on the edge of
 *  the bounds on average scores 50. */
const ZERO_SCORE_HALF_WIDTHS = 2;
const PERFECT = 100;

/** The score of `values` against bounds, all on `frequencies`, or null with nothing to judge. */
export function preferenceScore(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): number | null {
	const points = frequencies.flatMap((frequency, index) => {
		const usable = frequency >= LOWEST_HZ && frequency <= HIGHEST_HZ && [values[index], upper[index], lower[index]].every(Number.isFinite);
		if (!usable) return [];
		const halfWidth = Math.max(MIN_HALF_WIDTH_DB, Math.abs(upper[index] - lower[index]) / 2);
		return [{ octave: Math.log2(frequency), gap: (upper[index] + lower[index]) / 2 - values[index], halfWidth }];
	});
	if (points.length < 2) return null;
	// Each point counts for the share of octaves it covers.
	const weights = points.map((_, index) => (points[Math.min(points.length - 1, index + 1)].octave - points[Math.max(0, index - 1)].octave) / 2);
	// The volume that brings the curve closest to the middle, by weighted least squares.
	let gapSum = 0;
	let precisionSum = 0;
	points.forEach(({ gap, halfWidth }, index) => {
		gapSum += (weights[index] * gap) / halfWidth ** 2;
		precisionSum += weights[index] / halfWidth ** 2;
	});
	const shift = gapSum / precisionSum;
	let squares = 0;
	let weightSum = 0;
	points.forEach(({ gap, halfWidth }, index) => {
		squares += weights[index] * ((gap - shift) / halfWidth) ** 2;
		weightSum += weights[index];
	});
	const rmsHalfWidths = Math.sqrt(squares / weightSum);
	return Math.round(PERFECT * Math.max(0, 1 - rmsHalfWidths / ZERO_SCORE_HALF_WIDTHS));
}
