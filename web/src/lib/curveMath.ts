// Curve math for drawing: one shared log grid, resampling onto it, smoothing and leveling.

import { FREQUENCY_RANGE } from './plot';
import { PSYCHOACOUSTIC, psychoacousticSmooth } from './psychoacoustic';

export { PSYCHOACOUSTIC };

const DISPLAY_POINTS = 480;

/** Every curve on the graph is resampled to this log-spaced grid, so they line up point for point. */
export const DISPLAY_GRID: number[] = Array.from(
	{ length: DISPLAY_POINTS },
	(_, index) => FREQUENCY_RANGE[0] * (FREQUENCY_RANGE[1] / FREQUENCY_RANGE[0]) ** (index / (DISPLAY_POINTS - 1)),
);
const OCTAVES_PER_STEP = Math.log2(FREQUENCY_RANGE[1] / FREQUENCY_RANGE[0]) / (DISPLAY_POINTS - 1);

/** The span a curve is leveled over, where most of the music and the EQ live. */
export const LEVEL_FROM_HZ = 200;
export const LEVEL_TO_HZ = 2000;

/** `values` at `frequencies`, read at each of `at` on a log axis. Holds the end values outside.
 *  Between points it follows a monotone cubic (Fritsch and Carlson), so a curve bends smoothly
 *  through its data points without overshooting them. Straight lines left a corner at each one. */
export function resample(frequencies: number[], values: number[], at: number[] = DISPLAY_GRID): number[] {
	if (frequencies.length === 0) return at.map(() => NaN);
	const positions = frequencies.map(Math.log);
	const slopes = monotoneSlopes(positions, values);
	let upper = 0;
	return at.map((frequency) => {
		while (upper < frequencies.length && frequencies[upper] < frequency) upper++;
		if (upper === 0) return values[0];
		if (upper === frequencies.length) return values[values.length - 1];
		const lower = upper - 1;
		const width = positions[upper] - positions[lower];
		const share = (Math.log(frequency) - positions[lower]) / width;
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

const resampledValues = new WeakMap<number[], number[]>();

/** A curve on the display grid, worked out once per curve, since every redraw needs it and a
 *  curve's points don't change. Callers mustn't change what it returns. */
export function onDisplayGrid(curve: { frequencies: number[]; values: number[] }): number[] {
	let values = resampledValues.get(curve.values);
	if (!values) {
		values = resample(curve.frequencies, curve.values);
		resampledValues.set(curve.values, values);
	}
	return values;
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

/** Smooths over about 1/`fraction` octave on the display grid. Two passes of a moving average
 *  make a triangle-shaped window, which rounds peaks off where one pass left them flat-topped
 *  with corners. */
export function smooth(values: number[], fraction: number): number[] {
	const reach = Math.max(1, Math.round(1 / fraction / 4 / OCTAVES_PER_STEP));
	return movingAverage(movingAverage(values, reach), reach);
}

/** How a curve is smoothed: 1/N octave, 0 for none, or psychoacoustic. */
export type Smoothing = number | typeof PSYCHOACOUSTIC;

export function applySmoothing(values: number[], smoothing: Smoothing, frequencies: number[] = DISPLAY_GRID): number[] {
	if (smoothing === PSYCHOACOUSTIC) return psychoacousticSmooth(values, frequencies);
	return smoothing > 0 ? smooth(values, smoothing) : values;
}

function movingAverage(values: number[], reach: number): number[] {
	const sums = [0];
	values.forEach((value) => sums.push(sums[sums.length - 1] + value));
	return values.map((_, index) => {
		const from = Math.max(0, index - reach);
		const to = Math.min(values.length, index + reach + 1);
		return (sums[to] - sums[from]) / (to - from);
	});
}

/** The average of `values` (on `frequencies`) between LEVEL_FROM_HZ and LEVEL_TO_HZ. */
export function levelOf(values: number[], frequencies: number[] = DISPLAY_GRID): number {
	let sum = 0;
	let count = 0;
	frequencies.forEach((frequency, index) => {
		if (frequency < LEVEL_FROM_HZ || frequency > LEVEL_TO_HZ || !Number.isFinite(values[index])) return;
		sum += values[index];
		count++;
	});
	return count > 0 ? sum / count : 0;
}

export function shift(values: number[], by: number): number[] {
	return values.map((value) => value + by);
}

export function subtract(values: number[], other: number[]): number[] {
	return values.map((value, index) => value - other[index]);
}

/** Fills gaps (NaN) with the nearest real value, so a curve that stops short still has a value
 *  everywhere. All gaps and it's flat at 0. */
export function fillGaps(values: number[]): number[] {
	const firstReal = values.findIndex(Number.isFinite);
	if (firstReal < 0) return values.map(() => 0);
	let last = values[firstReal];
	return values.map((value) => (Number.isFinite(value) ? (last = value) : last));
}

/** The average of several curves at each point, and how far they spread around it, as their
 *  standard deviation. */
export function averageAndSpread(curves: number[][]): { average: number[]; spread: number[] } {
	const count = curves.length;
	const average = curves[0].map((_, index) => curves.reduce((sum, curve) => sum + curve[index], 0) / count);
	const spread = average.map((mean, index) => Math.sqrt(curves.reduce((sum, curve) => sum + (curve[index] - mean) ** 2, 0) / count));
	return { average, spread };
}
