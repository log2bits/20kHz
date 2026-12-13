// Sound percentiles: how well a curve fits its kind's preference bounds, as most listeners hear
// it, against every product of that kind. A product is scored by its measurements' average, the one the + adds, and a curve on
// the graph by what the EQ would fit for it. Both are averaged over how ears move peaks and
// dips first, so a sharp treble peak that lands somewhere else in most ears isn't overcounted.

import { SvelteMap } from 'svelte/reactivity';
import { DISPLAY_GRID, fillGaps, subtract } from './curveMath';
import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { earShiftSmoothed } from './earShiftSmoothing.svelte';
import { erbSmoothed } from './erbSmoothing';
import { distanceFromMiddle, levelsAgainstMiddle, soundPercentile, toneAgainstMiddle, type ToneCurve } from './soundPercentile';
import { KIND_OF_CATEGORY, type MeasurementDb, type ProductDetail, type ProductSummary } from './database.svelte';
import type { Averages } from './averages';
import type { DeviceKind, HeadphoneKind } from './types';

/** Tone curves kept for hovering back over. Each is small, but a brand's takes a while to make. */
const TONES_KEPT = 48;

/** Scoring runs in slices about this long, so a new search's products don't stall typing. */
const SCORING_SLICE_MS = 8;

export class Scores {
	/** Each product's distance from the middle of its bounds once worked out. Null when it can't be scored. */
	private distances = new SvelteMap<number, number | null>();
	private pending = new Set<number>();
	private queue: ProductDetail[] = [];
	private draining = false;
	private tones = new Map<string, Promise<ToneCurve | null>>();

	constructor(
		private database: MeasurementDb,
		private averages: Averages,
	) {}

	/** A product's percentile, null when it has nothing to score, or undefined while it's worked out. */
	ofProduct(product: ProductDetail): number | null | undefined {
		const distance = this.distanceOfProduct(product);
		return distance == null ? distance : soundPercentile(distance, KIND_OF_CATEGORY[product.category]);
	}

	/** `products`, best sound percentile first and in their own order among ties, with those that
	 *  can't be scored last. Undefined until every one is worked out. */
	ranked(products: ProductSummary[]): ProductSummary[] | undefined {
		const distances = new Map<number, number | null>();
		for (const summary of products) {
			const detail = this.database.product(summary.product);
			const distance = detail ? this.distanceOfProduct(detail) : null;
			if (distance === undefined) return undefined;
			distances.set(summary.product, distance);
		}
		return [...products].sort((a, b) => (distances.get(a.product) ?? Infinity) - (distances.get(b.product) ?? Infinity));
	}

	/** The percentile of a compensated curve on the display grid, as the rig measured it. */
	ofCurve(values: number[], kind: HeadphoneKind): number | null {
		const distance = this.distanceOf(values, kind);
		return distance === null ? null : soundPercentile(distance, kind);
	}

	/** How far a compensated curve sits from the middle of its kind's bounds, as most people hear it. */
	distanceOf(values: number[], kind: HeadphoneKind): number | null {
		const bounds = this.averages.boundsFor(kind);
		if (!bounds) return null;
		const heard = averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
		return distanceFromMiddle(heard, bounds.upper, bounds.lower, DISPLAY_GRID);
	}

	/** How far above the middle of its kind's bounds a compensated curve sits over each range, in
	 *  dB, as most people hear it and at the volume that fits best. */
	levelsOf(values: number[], kind: HeadphoneKind, ranges: readonly [number, number][]): (number | null)[] {
		const bounds = this.averages.boundsFor(kind);
		if (!bounds) return ranges.map(() => null);
		const heard = averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
		return levelsAgainstMiddle(heard, bounds.upper, bounds.lower, DISPLAY_GRID, ranges);
	}

	/** A compensated curve against the middle of its kind's bounds, with ear-shift smoothing as the
	 *  graph draws it, at the volume that fits best. Its tiny graph and its sound profile both
	 *  come from this, so a sharp peak most ears don't hear doesn't call a curve bright. */
	toneOf(values: number[], kind: HeadphoneKind): ToneCurve | null {
		const bounds = this.averages.boundsFor(kind);
		if (!bounds) return null;
		return toneAgainstMiddle(earShiftSmoothed(values, kind), bounds.upper, bounds.lower, DISPLAY_GRID);
	}

	/** A product's tone, from the same average its percentile comes from. */
	productTone(product: ProductDetail): Promise<ToneCurve | null> {
		return this.keptTone(`product-${product.product}`, async () => {
			const average = await this.averages.compensatedAverage(product.measurement_list);
			return average && this.toneOf(average, KIND_OF_CATEGORY[product.category]);
		});
	}

	/** A brand's products of every kind as one curve as most people hear it, each against its
	 *  own kind's preference middle. What its percentile among every brand comes from. Null when
	 *  none can be scored. */
	async brandAcrossKinds(brand: string, kinds: readonly HeadphoneKind[]): Promise<number[] | null> {
		const products = await this.averages.productAveragesAcrossKinds(brand, kinds);
		const relative = products.flatMap(({ kind, values }) => {
			const middle = this.averages.middleFor(kind);
			return middle ? [subtract(averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS), middle)] : [];
		});
		return relative.length > 0 ? this.averages.acrossKindsAverageOf(relative) : null;
	}

	/** How far a brand's curve of every kind sits from 0, inside the shared bounds. */
	distanceAcrossKinds(relative: number[]): number | null {
		const bounds = this.averages.sharedBounds();
		return bounds && distanceFromMiddle(relative, bounds.upper, bounds.lower, DISPLAY_GRID);
	}

	/** A brand's tone among every brand, from the same curve its percentile comes from. */
	brandToneAcrossKinds(brand: string, kinds: readonly HeadphoneKind[]): Promise<ToneCurve | null> {
		return this.keptTone(`brand-all-${brand}`, async () => {
			const relative = await this.brandAcrossKinds(brand, kinds);
			const bounds = this.averages.sharedBounds();
			// Already averaged over ear shifts, so the 1 ERB left of ear-shift smoothing finishes it.
			return relative && bounds && toneAgainstMiddle(erbHeard(relative), bounds.upper, bounds.lower, DISPLAY_GRID);
		});
	}

	/** A brand's tone, from the same average its percentile comes from. */
	brandTone(brand: string, kind: HeadphoneKind): Promise<ToneCurve | null> {
		return this.keptTone(`brand-${kind}-${brand}`, async () => {
			const average = await this.averages.brandCompensatedAverage(brand, kind);
			return average && this.toneOf(average, kind);
		});
	}

	private keptTone(key: string, make: () => Promise<ToneCurve | null>): Promise<ToneCurve | null> {
		let tone = this.tones.get(key);
		if (tone) this.tones.delete(key);
		else tone = make().catch(() => null);
		// Back to the end, as the most recent.
		this.tones.set(key, tone);
		if (this.tones.size > TONES_KEPT) this.tones.delete(this.tones.keys().next().value!);
		return tone;
	}

	private distanceOfProduct(product: ProductDetail): number | null | undefined {
		if (!this.distances.has(product.product) && !this.pending.has(product.product)) {
			this.pending.add(product.product);
			this.queue.push(product);
			if (!this.draining) {
				this.draining = true;
				setTimeout(() => void this.drain());
			}
		}
		return this.distances.get(product.product);
	}

	/** Scores what's queued a slice at a time, letting the page draw and take input between. */
	private async drain(): Promise<void> {
		while (this.queue.length > 0) {
			const sliceEnd = performance.now() + SCORING_SLICE_MS;
			while (this.queue.length > 0 && performance.now() < sliceEnd) await this.score(this.queue.shift()!);
			await new Promise((resolve) => setTimeout(resolve));
		}
		this.draining = false;
	}

	private async score(product: ProductDetail): Promise<void> {
		try {
			const average = await this.averages.compensatedAverage(product.measurement_list);
			this.distances.set(product.product, average ? this.distanceOf(average, KIND_OF_CATEGORY[product.category]) : null);
		} catch {
			this.distances.set(product.product, null);
		} finally {
			this.pending.delete(product.product);
		}
	}

}

/** `values` smoothed by 1 ERB, its empty points kept empty. */
function erbHeard(values: number[]): number[] {
	return erbSmoothed(fillGaps(values), DISPLAY_GRID).map((value, point) => (Number.isFinite(values[point]) ? value : values[point]));
}
