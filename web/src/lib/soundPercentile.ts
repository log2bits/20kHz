// How well a curve fits preference bounds, as a percentile among every product of its kind in
// the database. At each frequency, how far the curve sits from the middle of the bounds is
// counted in half-widths of the bounds there: 0 on the middle, 1 on an edge. So the narrow parts,
// where listeners agree most, count for more. A miss of z half-widths costs ln(1 + z^2 / 2): near
// the middle about like its square, but far outside each doubling only adds about 1.4. So a curve
// that's already way outside somewhere loses a little more for going farther, not four times as
// much, and one wild region doesn't drown out everything else. A wide region off by a lot still
// costs a lot, since every octave of it counts. Each octave from 20 Hz to 20 kHz counts the same,
// as in Harman's preference model. The bounds widen a lot in the top octaves, where measurements
// get unreliable, so misses there cost little. The curve is shifted to the volume that fits best,
// since anyone can turn it up or down. A percentile of 90 means it sits closer to the middle than
// 90% of its kind.

import { SCORE_CUTOFFS } from './scoreCutoffs.ts';
import type { DeviceKind, HeadphoneKind } from './types';

/** The whole range people hear. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 20000;
/** About the smallest level change a listener can hear over a broad band. Where the bounds pinch
 *  tighter than this, a miss smaller than anyone could hear would swamp the score. */
const JUST_NOTICEABLE_DB = 1;
/** Closer than every product still only beats all the others, so it tops out here. */
const TOP_PERCENTILE = 99;
/** The best volume is found a step at a time. It settles well inside this many steps. */
const MOST_VOLUME_STEPS = 50;
/** A step smaller than this, in dB, means it has settled. */
const SETTLED_DB = 1e-6;

/** The share of `kind`'s products in the database that sit farther from the middle than this
 *  `distance`, as a whole percentile from 0 to 99. */
export function soundPercentile(distance: number, kind: HeadphoneKind): number {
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
	/** How many octaves the point covers. */
	weight: number;
}

/** What a miss of `z` half-widths costs: 0 on the middle, about 0.4 on an edge, growing slowly past it. */
function missCost(z: number): number {
	return Math.log(1 + z ** 2 / 2);
}

/** How much say a point `z` half-widths off gets when fitting by missCost: 1 on the fit, 2/3
 *  on an edge, 1/3 at twice that. */
export function missWeight(z: number): number {
	return 1 / (1 + z ** 2 / 2);
}

/** Half the bounds' width, never under what a listener could hear. */
export function boundsHalfWidth(upper: number, lower: number): number {
	return Math.max(JUST_NOTICEABLE_DB, Math.abs(upper - lower) / 2);
}

/** The curve against the middle of the bounds at each usable frequency, and the volume shift
 *  that brings it closest. It starts from least squares, weighted by octaves and the bounds' width,
 *  then reweights each point by how close it sits until the shift settles. Each step can only
 *  lower the total missCost, and far-off points end up with little say, so a wild region can't
 *  pull the volume off the rest. */
function fitToMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): { points: FitPoint[]; shift: number } | null {
	const usable = frequencies.flatMap((frequency, index) => {
		const inRange = frequency >= LOWEST_HZ && frequency <= HIGHEST_HZ && [values[index], upper[index], lower[index]].every(Number.isFinite);
		if (!inRange) return [];
		return [{ octave: Math.log2(frequency), gap: (upper[index] + lower[index]) / 2 - values[index], halfWidth: boundsHalfWidth(upper[index], lower[index]) }];
	});
	if (usable.length < 2) return null;
	const points = usable.map((point, index) => ({ ...point, weight: (usable[Math.min(usable.length - 1, index + 1)].octave - usable[Math.max(0, index - 1)].octave) / 2 }));
	let shift = weightedShift(points, () => 1);
	for (let step = 0; step < MOST_VOLUME_STEPS; step++) {
		const next = weightedShift(points, ({ gap, halfWidth }) => missWeight((gap - shift) / halfWidth));
		const settled = Math.abs(next - shift) < SETTLED_DB;
		shift = next;
		if (settled) break;
	}
	return { points, shift };
}

/** The shift that zeroes the points' gaps on average, each weighted by its octaves, the bounds'
 *  width and `closeness`. */
function weightedShift(points: FitPoint[], closeness: (point: FitPoint) => number): number {
	let gapSum = 0;
	let precisionSum = 0;
	for (const point of points) {
		const precision = (point.weight * closeness(point)) / point.halfWidth ** 2;
		gapSum += precision * point.gap;
		precisionSum += precision;
	}
	return precisionSum > 0 ? gapSum / precisionSum : 0;
}

/** How far `values` sits from the middle of the bounds, as the average missCost over octaves, at the
 *  volume that brings it closest. 0 is on the middle everywhere. Null with nothing to judge. */
export function distanceFromMiddle(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[]): number | null {
	const fit = fitToMiddle(values, upper, lower, frequencies);
	if (!fit) return null;
	let costSum = 0;
	let weightSum = 0;
	for (const { gap, halfWidth, weight } of fit.points) {
		costSum += weight * missCost((gap - fit.shift) / halfWidth);
		weightSum += weight;
	}
	return costSum / weightSum;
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
