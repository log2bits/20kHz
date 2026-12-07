// How spread out a group of curves is, drawn as a band around their average.

/** Where a group of curves lies at each point, as a lower and upper edge. */
export interface Spread {
	upper: number[];
	lower: number[];
}

/** The band holding the middle `share` of the curves at each point, so 1 is the lowest to the
 *  highest. Between curves it's interpolated. */
export function spreadOf(curves: number[][], share: number): Spread {
	const outside = (1 - share) / 2;
	const at = (sorted: number[], fraction: number) => {
		const position = fraction * (sorted.length - 1);
		const below = Math.floor(position);
		const above = Math.min(below + 1, sorted.length - 1);
		return sorted[below] + (sorted[above] - sorted[below]) * (position - below);
	};
	const upper: number[] = [];
	const lower: number[] = [];
	curves[0].forEach((_, index) => {
		const sorted = curves.map((curve) => curve[index]).sort((a, b) => a - b);
		lower.push(at(sorted, outside));
		upper.push(at(sorted, 1 - outside));
	});
	return { upper, lower };
}
