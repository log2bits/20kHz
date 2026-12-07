// How spread out a group of curves is, like the lowest and highest edging a search preview.

/** Where a group of curves lies at each point, as a lower and upper edge. */
export interface Spread {
	upper: number[];
	lower: number[];
}

/** The lowest and highest of the curves at each point. */
export function rangeOf(curves: number[][]): Spread {
	return {
		upper: curves[0].map((_, index) => Math.max(...curves.map((curve) => curve[index]))),
		lower: curves[0].map((_, index) => Math.min(...curves.map((curve) => curve[index]))),
	};
}
