// An average that leans toward where most curves agree. At each frequency it starts from the
// plain average, then gives each curve a say of missWeight, from how far it sits from the
// average in half-widths of the preference bounds there, until the average settles. A few
// curves far off at one frequency, like an unsealed earbud's bass among sealed in-ears, count
// for little there and still count fully everywhere else. It's the same cost the sound
// percentile uses, so the average is the curve the score finds most typical.

import { missWeight } from './soundPercentile.ts';

/** The average settles well inside this many steps. */
const MOST_STEPS = 50;
/** A step smaller than this, in dB, means it has settled. */
const SETTLED_DB = 1e-6;

/** The average of `curves` at each point, robust to outliers at that point. Where a half-width
 *  isn't known, the plain average. */
export function robustAverageOf(curves: readonly (readonly number[])[], halfWidths: readonly number[]): number[] {
	return curves[0].map((_, index) => {
		const values = curves.map((curve) => curve[index]);
		const halfWidth = halfWidths[index];
		let average = values.reduce((sum, value) => sum + value, 0) / values.length;
		if (!Number.isFinite(halfWidth)) return average;
		for (let step = 0; step < MOST_STEPS; step++) {
			let sum = 0;
			let weightSum = 0;
			for (const value of values) {
				const weight = missWeight((value - average) / halfWidth);
				sum += weight * value;
				weightSum += weight;
			}
			const next = sum / weightSum;
			const settled = Math.abs(next - average) < SETTLED_DB;
			average = next;
			if (settled) break;
		}
		return average;
	});
}
