// How well a curve fits preference bounds, as a percentile among every product of its kind in
// the database. At each frequency, how far the curve sits from the middle of the bounds is
// counted in half-widths of the bounds there: 0 on the middle, 1 on an edge. So the narrow parts,
// where listeners agree most, count for more. The curve is shifted to the volume that fits best,
// since anyone can turn it up or down. A percentile of 90 means it sits closer to the middle than
// 90% of its kind.

import { SCORE_CUTOFFS } from './scoreCutoffs.ts';
import type { DeviceKind } from './types';

/** Past these, measurements are too unreliable to judge by. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 16000;
/** Where the bounds pinch tighter than this, a stray tenth of a dB would swamp the score. */
const MIN_HALF_WIDTH_DB = 1;
/** Closer than every product still only beats all the others, so it tops out here. */
const TOP_PERCENTILE = 99;

/** The share of `kind`'s products in the database that sit farther from the middle than this
 *  `distance`, as a whole percentile from 0 to 99. */
export function soundPercentile(distance: number, kind: DeviceKind): number {
	return percentileAmong(distance, SCORE_CUTOFFS[kind]);
}

/** Like soundPercentile, against `cutoffs`: the distance at each percentile, closest first. */
export function percentileAmong(distance: number, cutoffs: readonly number[]): number {
	const last = cutoffs.length - 1;
	let closer = last;
	const above = cutoffs.findIndex((cutoff) => cutoff > distance);
	if (above === 0) closer = 0;
	else if (above > 0) {
		const below = above - 1;
		closer = below + (distance - cutoffs[below]) / (cutoffs[above] - cutoffs[below]);
	}
	const farther = 100 * (1 - closer / last);
	return Math.min(TOP_PERCENTILE, Math.floor(farther));
}

/** How far `values` sits from the middle of the bounds, as an RMS over octaves in half-widths of
 *  the bounds, at the volume that brings it closest. Null with nothing to judge. */
export function distanceFromMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): number | null {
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
	return Math.sqrt(squares / weightSum);
}
