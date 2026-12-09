// Sound percentiles: how well a curve fits its kind's preference bounds, as most listeners hear
// it, against every product of that kind. A product is scored by its measurements' average, the one the + adds, and a curve on
// the graph by what the EQ would fit for it. Both are averaged over how ears move peaks and
// dips first, so a sharp treble peak that lands somewhere else in most ears isn't overcounted.

import { SvelteMap } from 'svelte/reactivity';
import { averageOf, DISPLAY_GRID, resample } from './curveMath';
import { bestQuarter } from './brandScore';
import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { distanceFromMiddle, levelsAgainstMiddle, soundPercentile, toneAgainstMiddle, type ToneCurve } from './soundPercentile';
import { type MeasurementDb, type ProductCategory, type ProductDetail, type ProductSummary } from './database.svelte';
import type { Averages } from './averages';
import type { DeviceKind } from './types';

/** Tone curves kept for hovering back over. Each is small, but a brand's takes a while to make. */
const TONES_KEPT = 48;

/** Scoring runs in slices about this long, so a new search's products don't stall typing. */
const SCORING_SLICE_MS = 8;

const KIND_OF_CATEGORY: Record<ProductCategory, DeviceKind> = { headphones: 'over_ear', iem: 'iem' };
const CATEGORY_OF_KIND: Record<DeviceKind, ProductCategory> = { over_ear: 'headphones', iem: 'iem' };

interface Bounds {
	upper: number[];
	lower: number[];
}

export class Scores {
	/** Each product's distance from the middle of its bounds once worked out. Null when it can't be scored. */
	private distances = new SvelteMap<number, number | null>();
	private pending = new Set<number>();
	private queue: ProductDetail[] = [];
	private draining = false;
	private bounds = new Map<DeviceKind, Bounds | null>();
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
	ofCurve(values: number[], kind: DeviceKind): number | null {
		const distance = this.distanceOf(values, kind);
		return distance === null ? null : soundPercentile(distance, kind);
	}

	/** How far a compensated curve sits from the middle of its kind's bounds, as most people hear it. */
	distanceOf(values: number[], kind: DeviceKind): number | null {
		const bounds = this.boundsFor(kind);
		if (!bounds) return null;
		const heard = averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
		return distanceFromMiddle(heard, bounds.upper, bounds.lower, DISPLAY_GRID);
	}

	/** How far above the middle of its kind's bounds a compensated curve sits over each range, in
	 *  dB, as most people hear it and at the volume that fits best. */
	levelsOf(values: number[], kind: DeviceKind, ranges: readonly [number, number][]): (number | null)[] {
		const bounds = this.boundsFor(kind);
		if (!bounds) return ranges.map(() => null);
		const heard = averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
		return levelsAgainstMiddle(heard, bounds.upper, bounds.lower, DISPLAY_GRID, ranges);
	}

	/** A compensated curve against the middle of its kind's bounds, as most people hear it and at
	 *  the volume that fits best. */
	toneOf(values: number[], kind: DeviceKind): ToneCurve | null {
		const bounds = this.boundsFor(kind);
		if (!bounds) return null;
		const heard = averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
		return toneAgainstMiddle(heard, bounds.upper, bounds.lower, DISPLAY_GRID);
	}

	/** A product's tone, from the same average its percentile comes from. */
	productTone(product: ProductDetail): Promise<ToneCurve | null> {
		return this.keptTone(`product-${product.product}`, async () => {
			const average = await this.averages.compensatedAverage(product.measurement_list);
			return average && this.toneOf(average, KIND_OF_CATEGORY[product.category]);
		});
	}

	/** A brand's tone, from the average of its best quarter of products, the same ones its
	 *  percentile comes from. */
	brandTone(brand: string, kind: DeviceKind): Promise<ToneCurve | null> {
		return this.keptTone(`brand-${kind}-${brand}`, async () => {
			const scored = (await this.averages.brandCompensatedAverages(brand, kind)).flatMap((average) => {
				const distance = this.distanceOf(average, kind);
				return distance === null ? [] : [{ average, distance }];
			});
			if (scored.length === 0) return null;
			// Closer is better, so the best have the smallest distance.
			const best = bestQuarter(scored, ({ distance }) => -distance);
			return this.toneOf(averageOf(best.map(({ average }) => average)), kind);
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

	/** The kind's preference bounds on the display grid, compensated for the reference rig. */
	private boundsFor(kind: DeviceKind): Bounds | null {
		if (!this.bounds.has(kind)) {
			const target = this.database.targets.find((each) => each.kind === 'bounds' && each.category === CATEGORY_OF_KIND[kind]);
			const curves = target ? this.database.targetCurves(target.target).curves : [];
			const [upper, lower] = curves.map((curve) => resample(curve.frequencies, curve.values));
			this.bounds.set(kind, upper && lower ? { upper, lower } : null);
		}
		return this.bounds.get(kind)!;
	}
}
