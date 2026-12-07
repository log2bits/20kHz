// How well a curve fits preference bounds, from 0 to 100. At each frequency, how far the curve
// sits from the middle of the bounds is counted in half-widths of the bounds there: 0 on the
// middle, 1 on an edge. So the narrow parts, where listeners agree most, count for more. The
// curve is shifted to the volume that fits best, since anyone can turn it up or down. Each kind's
// closest product in the database sets its 100, and anything as close or closer, like a curve on
// the exact middle, scores 100 too. So a score compares products of one kind, not across kinds.

import type { DeviceKind } from './types';

/** Past these, measurements are too unreliable to judge by. */
const LOWEST_HZ = 20;
const HIGHEST_HZ = 16000;
/** Where the bounds pinch tighter than this, a stray tenth of a dB would swamp the score. */
const MIN_HALF_WIDTH_DB = 1;
/** Each kind's closest product's distance from the middle of its bounds, which scores 100: the
 *  Sennheiser HE 1 for over-ears and the CrinEar Reference CanJam NYC 2025 prototype for in-ears. */
const PERFECT_HALF_WIDTHS: Record<DeviceKind, number> = { over_ear: 0.323, iem: 0.228 };
/** An RMS this many half-widths from the middle scores 0. */
const ZERO_SCORE_HALF_WIDTHS = 2;
const PERFECT = 100;

/** The score of `values` against bounds, all on `frequencies`, or null with nothing to judge. */
export function preferenceScore(values: readonly number[], upper: readonly number[], lower: readonly number[], frequencies: readonly number[], kind: DeviceKind): number | null {
	const distance = distanceFromMiddle(values, upper, lower, frequencies);
	if (distance === null) return null;
	const share = (ZERO_SCORE_HALF_WIDTHS - distance) / (ZERO_SCORE_HALF_WIDTHS - PERFECT_HALF_WIDTHS[kind]);
	return Math.round(PERFECT * Math.min(1, Math.max(0, share)));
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
