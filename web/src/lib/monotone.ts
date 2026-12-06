// A smooth curve through points that never overshoots them, for resampling curves and for
// reading a share off a spread's quantiles.

/** A monotone cubic (Fritsch and Carlson) through `values` at rising `positions`, read at each
 *  of rising `at`. Holds the end values outside. */
export function monotoneThrough(positions: number[], values: number[], at: number[]): number[] {
	if (positions.length === 0) return at.map(() => NaN);
	const slopes = monotoneSlopes(positions, values);
	let upper = 0;
	return at.map((position) => {
		while (upper < positions.length && positions[upper] < position) upper++;
		if (upper === 0) return values[0];
		if (upper === positions.length) return values[values.length - 1];
		const lower = upper - 1;
		const width = positions[upper] - positions[lower];
		const share = (position - positions[lower]) / width;
		const squared = share * share;
		const cubed = squared * share;
		return (
			(2 * cubed - 3 * squared + 1) * values[lower] +
			(cubed - 2 * squared + share) * width * slopes[lower] +
			(-2 * cubed + 3 * squared) * values[upper] +
			(cubed - squared) * width * slopes[upper]
		);
	});
}

/** The slope at each point that keeps a cubic through them from overshooting. */
function monotoneSlopes(positions: number[], values: number[]): number[] {
	const count = values.length;
	const secants = Array.from({ length: Math.max(0, count - 1) }, (_, index) => (values[index + 1] - values[index]) / (positions[index + 1] - positions[index]));
	return values.map((_, index) => {
		if (count < 2) return 0;
		if (index === 0) return secants[0];
		if (index === count - 1) return secants[count - 2];
		const before = secants[index - 1];
		const after = secants[index];
		if (before * after <= 0) return 0;
		const widthBefore = positions[index] - positions[index - 1];
		const widthAfter = positions[index + 1] - positions[index];
		const weightBefore = 2 * widthAfter + widthBefore;
		const weightAfter = widthAfter + 2 * widthBefore;
		return (weightBefore + weightAfter) / (weightBefore / before + weightAfter / after);
	});
}
