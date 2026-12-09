// How well a curve fits preference bounds, as a percentile among every product of its kind in
// the database. At each frequency, how far the curve sits from the middle of the bounds is
// counted in half-widths of the bounds there: 0 on the middle, 1 on an edge. So the narrow parts,
// where listeners agree most, count for more. Frequencies are weighted by ERB, the width of the
// ear's own filters, so each filter counts once and the bass doesn't outweigh the mids. The curve is shifted to the volume that fits best,
// since anyone can turn it up or down. A percentile of 90 means it sits closer to the middle than
// 90% of its kind.

import { erbNumber } from './erbSmoothing.ts';
import { SCORE_CUTOFFS } from './scoreCutoffs.ts';
import type { DeviceKind } from './types';

/** Past these, measurements are too unreliable to judge by. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 16000;
/** About the smallest level change a listener can hear over a broad band. Where the bounds pinch
 *  tighter than this, a miss smaller than anyone could hear would swamp the score. */
const JUST_NOTICEABLE_DB = 1;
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

interface FitPoint {
	octave: number;
	/** The middle of the bounds minus the curve, in dB. */
	gap: number;
	halfWidth: number;
	/** How many ERBs the point covers. */
	weight: number;
}

/** The curve against the middle of the bounds at each usable frequency, and the volume shift
 *  that brings it closest, by least squares weighted by ERBs and the bounds' width. */
function fitToMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): { points: FitPoint[]; shift: number } | null {
	const usable = frequencies.flatMap((frequency, index) => {
		const inRange = frequency >= LOWEST_HZ && frequency <= HIGHEST_HZ && [values[index], upper[index], lower[index]].every(Number.isFinite);
		if (!inRange) return [];
		const halfWidth = Math.max(JUST_NOTICEABLE_DB, Math.abs(upper[index] - lower[index]) / 2);
		return [{ octave: Math.log2(frequency), gap: (upper[index] + lower[index]) / 2 - values[index], halfWidth }];
	});
	if (usable.length < 2) return null;
	const erbs = usable.map(({ octave }) => erbNumber(2 ** octave));
	const points = usable.map((point, index) => ({ ...point, weight: (erbs[Math.min(usable.length - 1, index + 1)] - erbs[Math.max(0, index - 1)]) / 2 }));
	let gapSum = 0;
	let precisionSum = 0;
	for (const { gap, halfWidth, weight } of points) {
		gapSum += (weight * gap) / halfWidth ** 2;
		precisionSum += weight / halfWidth ** 2;
	}
	return { points, shift: gapSum / precisionSum };
}

/** How far `values` sits from the middle of the bounds, as an RMS over ERBs in half-widths of
 *  the bounds, at the volume that brings it closest. Null with nothing to judge. */
export function distanceFromMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): number | null {
	const fit = fitToMiddle(values, upper, lower, frequencies);
	if (!fit) return null;
	let squares = 0;
	let weightSum = 0;
	for (const { gap, halfWidth, weight } of fit.points) {
		squares += weight * ((gap - fit.shift) / halfWidth) ** 2;
		weightSum += weight;
	}
	return Math.sqrt(squares / weightSum);
}

/** A curve against the middle of the bounds at the volume that fits best: at each usable
 *  frequency, how far above the middle it sits in dB (negative is below) and the bounds'
 *  half-width there. */
export interface ToneCurve {
	frequencies: number[];
	levels: number[];
	halfWidths: number[];
}

/** `values` against the middle of the bounds, at the same best volume as distanceFromMiddle.
 *  Null with nothing to judge. */
export function toneAgainstMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): ToneCurve | null {
	const fit = fitToMiddle(values, upper, lower, frequencies);
	if (!fit) return null;
	return {
		frequencies: fit.points.map(({ octave }) => 2 ** octave),
		levels: fit.points.map(({ gap }) => fit.shift - gap),
		halfWidths: fit.points.map(({ halfWidth }) => halfWidth),
	};
}

/** How far above the middle of the bounds `values` sits on average over each range, in dB, at
 *  the same best volume as distanceFromMiddle. Negative is below. Null for a range with nothing
 *  to judge. */
export function levelsAgainstMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[], ranges: readonly [number, number][]): (number | null)[] {
	const fit = fitToMiddle(values, upper, lower, frequencies);
	return ranges.map(([from, to]) => {
		const inside = fit?.points.filter(({ octave }) => octave >= Math.log2(from) && octave <= Math.log2(to)) ?? [];
		const weightSum = inside.reduce((sum, { weight }) => sum + weight, 0);
		if (!fit || weightSum === 0) return null;
		return inside.reduce((sum, { gap, weight }) => sum + weight * (fit.shift - gap), 0) / weightSum;
	});
}
