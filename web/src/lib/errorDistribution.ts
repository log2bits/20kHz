// Where a headphone's true response sits against one measurement of it, at each frequency, as
// the database measured it across sites. It isn't a normal spread: most measurements agree
// closely and a few miss by a lot, and it can lean one way. So it comes as quantiles, and a
// smooth curve through them gives the share below any level, its density and its coverage.

import { monotoneThrough } from './monotone.ts';

export interface ErrorDistribution {
	/** The share each quantile sits at, rising. */
	shares: number[];
	/** At each display grid point, where the truth sits at each share, in dB, rising. */
	quantiles: number[][];
}

/** How likely the truth is at each level, per dB, on an even grid of levels at each point. */
export interface DensityTable {
	fromDb: number;
	toDb: number;
	/** Levels per point, from `fromDb` to `toDb`. */
	bins: number;
	points: number;
	/** Point by point, then level by level. */
	density: Float32Array;
}

/** Past the outermost quantiles the share runs on to 0 and 1 over this many times the gap
 *  between the last two, so the far tail fades out instead of stopping. */
const TAIL_REACH = 2;
/** Quantiles that tie get pulled apart this much, so the curve through them stays defined. */
const MIN_GAP_DB = 1e-6;
const BISECTION_STEPS = 40;
/** The density is read off the slope of a curve through the quantiles, which kinks a little at
 *  each one. So each point's density is blurred by this share of its own width, the middle
 *  68%'s half width, which widens it by about 2%. */
const BLUR_SHARE = 0.2;
/** The blur's kernel reaches this many of its SDs each way. */
const BLUR_REACH_SDS = 3;
const ONE_SD_SHARES = [0.16, 0.84];

/** The share of the truth that sits below each of rising `levels`, at grid point `point`. */
export function sharesBelow(distribution: ErrorDistribution, point: number, levels: number[]): number[] {
	const quantiles = rising(distribution.quantiles[point]);
	const last = quantiles.length - 1;
	const from = quantiles[0] - TAIL_REACH * (quantiles[1] - quantiles[0]);
	const to = quantiles[last] + TAIL_REACH * (quantiles[last] - quantiles[last - 1]);
	return monotoneThrough([from, ...quantiles, to], [0, ...distribution.shares, 1], levels);
}

/** How far either side of the measurement holds `coverage` of the truth at grid point `point`. */
export function halfWidthCovering(distribution: ErrorDistribution, point: number, coverage: number): number {
	if (coverage <= 0) return 0;
	const quantiles = distribution.quantiles[point];
	let [low, high] = [0, 2 * Math.max(Math.abs(quantiles[0]), Math.abs(quantiles[quantiles.length - 1]))];
	for (let step = 0; step < BISECTION_STEPS; step++) {
		const middle = (low + high) / 2;
		const [below, above] = sharesBelow(distribution, point, [-middle, middle]);
		if (above - below < coverage) low = middle;
		else high = middle;
	}
	return (low + high) / 2;
}

/** The density at every point, on levels `binDb` apart that reach past every tail. */
export function densityTable(distribution: ErrorDistribution, binDb: number): DensityTable {
	const { quantiles } = distribution;
	const blurSds = quantiles.map((_, point) => {
		const [low, high] = levelsAt(distribution, point, ONE_SD_SHARES);
		return (BLUR_SHARE * (high - low)) / 2;
	});
	const blurReach = BLUR_REACH_SDS * Math.max(...blurSds);
	const reach = (each: number[], side: 1 | -1) => {
		const sorted = rising(each);
		const [outer, inner] = side < 0 ? [sorted[0], sorted[1]] : [sorted[sorted.length - 1], sorted[sorted.length - 2]];
		return outer + TAIL_REACH * (outer - inner) + side * blurReach;
	};
	const fromDb = Math.floor(Math.min(...quantiles.map((each) => reach(each, -1))) / binDb) * binDb;
	const toDb = Math.ceil(Math.max(...quantiles.map((each) => reach(each, 1))) / binDb) * binDb;
	const bins = Math.round((toDb - fromDb) / binDb) + 1;
	const edges = Array.from({ length: bins + 1 }, (_, edge) => fromDb + (edge - 0.5) * binDb);
	const density = new Float32Array(quantiles.length * bins);
	quantiles.forEach((_, point) => {
		const below = sharesBelow(distribution, point, edges);
		const raw = Array.from({ length: bins }, (_, bin) => (below[bin + 1] - below[bin]) / binDb);
		density.set(blurred(raw, blurSds[point] / binDb), point * bins);
	});
	return { fromDb, toDb, bins, points: quantiles.length, density };
}

/** The levels at `shares`, read back off the curve through the quantiles. */
function levelsAt(distribution: ErrorDistribution, point: number, shares: number[]): number[] {
	return monotoneThrough(distribution.shares, rising(distribution.quantiles[point]), shares);
}

/** `values` blurred by a normal kernel `sdBins` wide, keeping their sum. */
function blurred(values: number[], sdBins: number): number[] {
	if (sdBins < 0.5) return values;
	const reach = Math.ceil(BLUR_REACH_SDS * sdBins);
	const kernel = Array.from({ length: 2 * reach + 1 }, (_, index) => Math.exp(-0.5 * ((index - reach) / sdBins) ** 2));
	const total = kernel.reduce((sum, weight) => sum + weight, 0);
	return values.map((_, index) => {
		let sum = 0;
		for (let offset = -reach; offset <= reach; offset++) sum += (values[index + offset] ?? 0) * kernel[offset + reach];
		return sum / total;
	});
}

function rising(values: number[]): number[] {
	const result = [...values];
	for (let index = 1; index < result.length; index++) result[index] = Math.max(result[index], result[index - 1] + MIN_GAP_DB);
	return result;
}
