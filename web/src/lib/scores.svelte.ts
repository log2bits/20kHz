// Sound percentiles: how well a curve fits its kind's preference bounds, as most listeners hear
// it, against every product of that kind. A product is scored by its measurements' average, the one the + adds, and a curve on
// the graph by what the EQ would fit for it. Both are averaged over how ears move peaks and
// dips first, so a sharp treble peak that lands somewhere else in most ears isn't overcounted.

import { SvelteMap } from 'svelte/reactivity';
import { DISPLAY_GRID, resample } from './curveMath';
import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { distanceFromMiddle, soundPercentile } from './soundPercentile';
import { productName, type MeasurementDb, type ProductCategory, type ProductDetail } from './database.svelte';
import type { Averages } from './averages';
import type { DeviceKind } from './types';

const KIND_OF_CATEGORY: Record<ProductCategory, DeviceKind> = { headphones: 'over_ear', iem: 'iem' };
const CATEGORY_OF_KIND: Record<DeviceKind, ProductCategory> = { over_ear: 'headphones', iem: 'iem' };

interface Bounds {
	upper: number[];
	lower: number[];
}

export class Scores {
	/** Each product's percentile once worked out. Null when it can't be scored. */
	private products = new SvelteMap<number, number | null>();
	private pending = new Set<number>();
	private bounds = new Map<DeviceKind, Bounds | null>();

	constructor(
		private database: MeasurementDb,
		private averages: Averages,
	) {}

	/** A product's percentile, null when it has nothing to score, or undefined while it's worked out. */
	ofProduct(product: ProductDetail): number | null | undefined {
		if (!this.products.has(product.product)) void this.score(product);
		return this.products.get(product.product);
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

	private async score(product: ProductDetail): Promise<void> {
		if (this.pending.has(product.product)) return;
		this.pending.add(product.product);
		try {
			const average = await this.averages.compensatedAverage(product.measurement_list, productName(product));
			this.products.set(product.product, average ? this.ofCurve(average, KIND_OF_CATEGORY[product.category]) : null);
		} catch {
			this.products.set(product.product, null);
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
