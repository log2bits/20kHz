// Averages of database curves: a product's measurements, or a brand's products, as one line.
// Each curve has its DF taken off, converted to the 5128 when that's on, and is leveled first,
// so rigs and levels line up. Then the most common DF goes back on and the average is
// labeled with it, so As measured can show it as that rig reads it.

import { averageCurves } from './core';
import { applySmoothing, averageOf, DISPLAY_GRID, levelOf, resample, shift, subtract } from './curveMath';
import { CATEGORY_OF_KIND, productName, withDf, type MeasurementDb, type MeasurementInfo, type ProductDetail } from './database.svelte';
import { DEFAULT_SMOOTHING, NO_COMPENSATION, type AverageOf, type Library, type NewItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import { plural } from './numberText';
import { robustAverageOf } from './robustAverage';
import { boundsHalfWidth } from './soundPercentile';
import type { Curve, CurveMeta, DeviceKind, HeadphoneKind } from './types';

export interface Bounds {
	upper: number[];
	lower: number[];
}

/** One measurement on the display grid, DF off and leveled, with what it came from. */
interface Leveled {
	info: MeasurementInfo;
	values: number[];
	df: string | null;
	kind: DeviceKind;
}

/** One of a preview's curves: a product's measurement or a brand's product, on the display
 *  grid and smoothed, with what it is. */
export interface PreviewCurve {
	values: number[];
	/** Who measured it, or the product's name. */
	label: string;
	/** Set for a product's measurement, so it can be picked out. */
	measurement: number | null;
	/** Set for a brand's product, so it can be opened. */
	product: ProductDetail | null;
}

/** What hovering a product or brand draws: its curves and their average, or the one curve. */
export interface AveragePreview {
	curves: PreviewCurve[];
	average: number[];
	/** How many curves there are, like "28 measurements" or "140 products". */
	of: string;
	/** What the solid line is when it isn't their average, like bounds' middle. */
	middle?: string;
}

/** Previews kept for hovering back over. A big brand's is hundreds of curves, so only the most
 *  recent ones stay. */
const PREVIEWS_KEPT = 24;

export class Averages {
	private previews = new Map<string, AveragePreview>();
	private bounds = new Map<DeviceKind, Bounds | null>();

	constructor(
		private database: MeasurementDb,
		private library: Library,
	) {}

	/** The kind's preference bounds on the display grid, compensated for the reference rig. */
	boundsFor(kind: HeadphoneKind): Bounds | null {
		if (!this.bounds.has(kind)) {
			const target = this.database.targets.find((each) => each.kind === 'bounds' && each.category === CATEGORY_OF_KIND[kind]);
			const curves = target ? this.database.targetCurves(target.target).curves : [];
			const [upper, lower] = curves.map((curve) => resample(curve.frequencies, curve.values));
			this.bounds.set(kind, upper && lower ? { upper, lower } : null);
		}
		return this.bounds.get(kind)!;
	}

	/** A brand's products as one curve, robust to the few far off at each frequency, so an odd
	 *  product or two doesn't drag it. Plain when the kind has no bounds to scale by. */
	brandAverageOf(products: number[][], kind: HeadphoneKind): number[] {
		const bounds = this.boundsFor(kind);
		if (!bounds) return averageOf(products);
		return robustAverageOf(products, bounds.upper.map((upper, index) => boundsHalfWidth(upper, bounds.lower[index])));
	}

	/** One measurement's curve, left and right averaged, with the id of the DF it comes off by. */
	async measurementCurve(info: MeasurementInfo, name: string): Promise<{ curve: Curve; df: string | null; channelCount: number }> {
		const { channels, df } = await this.database.curves(info.measurement);
		const curve = channels.length > 1 ? averageCurves(channels) : channels[0];
		curve.meta = { ...channels[0].meta, name, channel: channels.length > 1 ? 'average' : channels[0].meta.channel };
		return { curve, df, channelCount: channels.length };
	}

	/** The average of a product's measurements that have a DF, as an item to add. */
	async productItem(product: ProductDetail, measurements: MeasurementInfo[]): Promise<NewItem> {
		const curves = await this.leveled(withDf(measurements));
		return this.item(productName(product), curves.map((curve) => [curve]), null);
	}

	/** The average of a brand's products, each its measurements' average first. */
	async brandItem(brand: string, kind: HeadphoneKind): Promise<NewItem> {
		const groups = (await this.brandGroups(brand, kind)).map(({ curves }) => curves);
		return this.item(brand, groups, groups.length, (products) => this.brandAverageOf(products, kind));
	}

	/** A product as hovering draws it. Kept, so hovering back over one is instant. `asMeasured`
	 *  leaves each measurement's DF on, for the graph's "As measured". */
	async productPreview(product: ProductDetail, asMeasured = false): Promise<AveragePreview> {
		return this.kept(`product-${product.product}-${asMeasured}`, async () => {
			const leveled = await this.leveled(withDf(product.measurement_list), this.library.convertToReference, asMeasured);
			const curves = leveled.map(({ info, values }) => ({ values: smoothed(values), label: info.measurer || info.site, measurement: info.measurement, product: null }));
			return { curves, average: averageOf(curves.map(({ values }) => values)), of: plural(curves.length, 'measurement') };
		});
	}

	async brandPreview(brand: string, kind: HeadphoneKind, asMeasured = false): Promise<AveragePreview> {
		return this.kept(`brand-${kind}-${brand}-${asMeasured}`, async () => {
			const curves = (await this.brandGroups(brand, kind, this.library.convertToReference, asMeasured)).map(({ product, curves }) => ({
				values: smoothed(averageOf(curves.map(({ values }) => values))),
				label: productName(product),
				measurement: null,
				product,
			}));
			return { curves, average: this.brandAverageOf(curves.map(({ values }) => values), kind), of: plural(curves.length, 'product') };
		});
	}

	private async kept(key: string, make: () => Promise<AveragePreview>): Promise<AveragePreview> {
		const fullKey = `${key}-${this.library.convertToReference}`;
		const kept = this.previews.get(fullKey);
		if (kept) {
			// Back to the end, as the most recent.
			this.previews.delete(fullKey);
			this.previews.set(fullKey, kept);
			return kept;
		}
		const made = await make();
		this.previews.set(fullKey, made);
		if (this.previews.size > PREVIEWS_KEPT) this.previews.delete(this.previews.keys().next().value!);
		return made;
	}

	/** Each of a brand's products with a DF on at least one measurement, as its leveled curves.
	 *  All of them are read in one go. */
	private async brandGroups(brand: string, kind: HeadphoneKind, convert = this.library.convertToReference, asMeasured = false): Promise<{ product: ProductDetail; curves: Leveled[] }[]> {
		const products = this.database.brandProducts(brand, kind).flatMap((summary) => this.database.product(summary.product) ?? []);
		const measurements = products.map((product) => withDf(product.measurement_list));
		const leveled = await this.leveled(measurements.flat(), convert, asMeasured);
		let start = 0;
		const groups = products.map((product, index) => ({ product, curves: leveled.slice(start, (start += measurements[index].length)) }));
		return groups.filter(({ curves }) => curves.length > 0);
	}

	/** Measurements averaged with their DFs off, each converted to the 5128 where it can be, on
	 *  the display grid. Null when none of them has a DF. Converting always, whatever the
	 *  setting, keeps a product's score from changing with it. */
	async compensatedAverage(measurements: MeasurementInfo[]): Promise<number[] | null> {
		const curves = await this.leveled(withDf(measurements), true);
		return curves.length ? averageOf(curves.map((curve) => curve.values)) : null;
	}

	/** A brand's curve as it's scored: each product's compensatedAverage, then their average. Null
	 *  when none of its products has a DF. */
	async brandCompensatedAverage(brand: string, kind: HeadphoneKind): Promise<number[] | null> {
		const groups = await this.brandGroups(brand, kind, true);
		return groups.length ? this.brandAverageOf(groups.map(({ curves }) => averageOf(curves.map((curve) => curve.values))), kind) : null;
	}

	private async leveled(measurements: MeasurementInfo[], convert = this.library.convertToReference, asMeasured = false): Promise<Leveled[]> {
		if (measurements.length === 0) return [];
		const curves = await this.database.gridCurves(measurements.map((info) => info.measurement));
		return curves.map(({ values, df, kind }, index) => ({ info: measurements[index], df, kind, values: this.withoutDf(values, asMeasured ? null : df, kind, convert) }));
	}

	/** A curve on the display grid with its DF off, if it has one, leveled to its median. */
	private withoutDf(values: number[], df: string | null, kind: DeviceKind, convert: boolean): number[] {
		const field = df ? this.library.compensationOnGrid(df, kind, convert) : null;
		const compensated = field ? subtract(values, field) : values;
		return shift(compensated, -levelOf(compensated));
	}

	/** One line from groups of curves: each group averaged, then the groups by `combine`. For a
	 *  product each group is one measurement. */
	private async item(name: string, groups: Leveled[][], products: number | null, combine = averageOf): Promise<NewItem> {
		const curves = groups.flat();
		if (curves.length === 0) throw new Error('none of its measurements has a DF');
		// Its rig, kind and coupling come from its first measurement, read in full.
		const { curve: first } = await this.measurementCurve(curves[0].info, name);
		const groupAverages = groups.map((group) => averageOf(group.map((curve) => curve.values)));
		const convert = this.library.convertToReference;
		const convertedDfs = curves.flatMap(({ df, kind }) => (convert && df && this.library.conversionAfter(df, kind) ? [df] : []));
		const average: AverageOf = {
			measurements: curves.length,
			products,
			converted: [...new Set(convertedDfs)].map((df) => ({ df, count: convertedDfs.filter((each) => each === df).length })),
		};
		const meta: CurveMeta = { ...first.meta, name, rig: 'other', domain: 'compensated', channel: 'average', source: '', measurer: '', date: '' };
		const what = products === null ? plural(curves.length, 'measurement') : plural(products, 'product');
		const convertedNote = convertedDfs.length ? `, ${convertedDfs.length} of them converted to the B&K 5128` : '';
		const leaning = products === null ? '' : ', leaning at each frequency toward where most of them agree';
		const note = `The average of ${what}${leaning}, each measurement with its own DF off${convertedNote}`;
		const compensated: Curve = { frequencies: [...DISPLAY_GRID], values: combine(groupAverages), meta, history: [] };
		const df = mostCommonDf(curves);
		const source: LoadedCurve = { curve: df ? this.library.withDfOn(compensated, df, convert) : compensated, note, warnings: [] };
		const dfStatus = df ? { kind: 'verified' as const, df, text: 'Most common DF among its measurements.' } : null;
		return { kind: 'curve', name: `${name}, ${what}`, source, df: df ?? NO_COMPENSATION, dfStatus, average };
	}
}

function mostCommonDf(curves: Leveled[]): string | null {
	const counts = new Map<string, number>();
	for (const { df } of curves) if (df) counts.set(df, (counts.get(df) ?? 0) + 1);
	let best: string | null = null;
	for (const [df, count] of counts) if (best === null || count > counts.get(best)!) best = df;
	return best;
}

function smoothed(values: number[]): number[] {
	return applySmoothing(values, DEFAULT_SMOOTHING);
}
