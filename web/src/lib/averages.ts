// Averages of database curves: a product's measurements, or a brand's products, as one line.
// Each curve has its DF taken off, converted to the 5128 when that's on, and is leveled first,
// so rigs and levels line up. Then the most common DF goes back on and the average is
// labeled with it, so As measured can show it as that rig reads it.

import { averageCurves } from './core';
import { applySmoothing, averageOf, DISPLAY_GRID, levelOf, resample, shift, subtract } from './curveMath';
import { CATEGORY_OF_KIND, inAverage, productName, withDf, type MeasurementDb, type MeasurementInfo, type ProductDetail } from './database.svelte';
import { DEFAULT_SMOOTHING, NO_COMPENSATION, type AverageOf, type Library, type NewItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import type { Dfs } from './dfs';
import { plural } from './numberText';
import { robustAverageOf } from './robustAverage';
import { inBatches } from './yieldToBrowser';
import { boundsHalfWidth } from './soundPercentile';
import type { Curve, CurveMeta, DeviceKind, HeadphoneKind } from './types';

export interface Bounds {
	upper: number[];
	lower: number[];
}

/** The kinds the database has products of. */
export const PRODUCT_KINDS: readonly HeadphoneKind[] = ['over_ear', 'iem'];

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
/** Curves leveled per batch, between which the page can draw. */
const LEVEL_BATCH = 32;
/** A brand's products smoothed or moved per batch, likewise. */
const PRODUCT_BATCH = 8;

/** A brand's product as its preview draws it: its measurements' average, smoothed. */
function productCurve({ product, curves }: { product: ProductDetail; curves: Leveled[] }): PreviewCurve {
	return { values: smoothed(productAverageOf(curves)), label: productName(product), measurement: null, product };
}

/** A product's measurements as one curve, leaving out those far from the rest. */
function productAverageOf(curves: Leveled[]): number[] {
	return averageOf(inAverage(curves).map(({ values }) => values));
}

export class Averages {
	private previews = new Map<string, AveragePreview>();
	private bounds = new Map<DeviceKind, Bounds | null>();

	constructor(
		private database: MeasurementDb,
		private library: Library,
	) {}

	private get dfs(): Dfs {
		return this.library.dfs;
	}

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

	/** The middle of the kind's preference bounds, which vs preference draws every curve against. */
	middleFor(kind: HeadphoneKind): number[] | null {
		const bounds = this.boundsFor(kind);
		return bounds && bounds.upper.map((upper, index) => (upper + bounds.lower[index]) / 2);
	}

	/** The bounds vs preference draws when it shows every kind: each kind's half-width averaged,
	 *  around 0, since every curve sits against its own kind's middle there. Null without both. */
	sharedBounds(): Bounds | null {
		const all = PRODUCT_KINDS.map((kind) => this.boundsFor(kind));
		if (all.some((bounds) => !bounds)) return null;
		const half = DISPLAY_GRID.map((_, index) => all.reduce((sum, bounds) => sum + Math.abs(bounds!.upper[index] - bounds!.lower[index]) / 2, 0) / all.length);
		return { upper: half, lower: half.map((value) => -value) };
	}

	/** A brand's products of every kind as one curve, each against its own kind's preference
	 *  middle, robust to the few far off as brandAverageOf is, with the shared bounds' widths. */
	acrossKindsAverageOf(relative: number[][]): number[] {
		const bounds = this.sharedBounds();
		if (!bounds) return averageOf(relative);
		return robustAverageOf(relative, bounds.upper.map((upper, index) => boundsHalfWidth(upper, bounds.lower[index])));
	}

	/** Each of a brand's products of `kinds` as its compensated average, converted to the 5128, with
	 *  its kind. What the brand's percentile among every brand is scored from. */
	async productAveragesAcrossKinds(brand: string, kinds: readonly HeadphoneKind[]): Promise<{ kind: HeadphoneKind; values: number[] }[]> {
		const all = await Promise.all(kinds.map(async (kind) => (await this.brandGroups(brand, kind, true)).map(({ curves }) => ({ kind, values: productAverageOf(curves) }))));
		return all.flat();
	}

	/** A brand's products of every kind it makes, as adding it vs preference draws it: each
	 *  product against its own kind's preference middle, then averaged. The line is put on
	 *  `onto`'s middle, so it's an item of that kind and sits on 0 like the rest. */
	async brandItemAcrossKinds(brand: string, kinds: readonly HeadphoneKind[], onto: HeadphoneKind): Promise<NewItem> {
		const groups = await this.relativeGroups(brand, kinds, onto);
		const middle = this.middleFor(onto);
		const note = `The average of ${plural(groups.length, 'product')} of every kind, each against its own kind's preference middle, leaning at each frequency toward where most of them agree`;
		return this.item(brand, groups.map(({ curves }) => curves), groups.length, (products) => shiftOnto(this.acrossKindsAverageOf(products.map((values) => subtract(values, middle ?? zeros()))), middle), note);
	}

	/** A brand's products of every kind, as hovering it vs preference draws them. */
	async brandPreviewAcrossKinds(brand: string, kinds: readonly HeadphoneKind[], onto: HeadphoneKind): Promise<AveragePreview> {
		return this.kept(`brand-all-${kinds.join('-')}-${onto}-${brand}`, async () => {
			const middle = this.middleFor(onto) ?? zeros();
			const curves = await inBatches(await this.relativeGroups(brand, kinds, onto), PRODUCT_BATCH, (batch) => batch.map(productCurve));
			const average = shiftOnto(this.acrossKindsAverageOf(curves.map(({ values }) => subtract(values, middle))), middle);
			return { curves, average, of: plural(curves.length, 'product') };
		});
	}

	/** A brand's products of `kinds`, each curve moved from its own kind's preference middle onto
	 *  `onto`'s, `onto`'s products first so the item takes its rig and kind. */
	private async relativeGroups(brand: string, kinds: readonly HeadphoneKind[], onto: HeadphoneKind): Promise<{ product: ProductDetail; curves: Leveled[] }[]> {
		const ordered = [onto, ...kinds.filter((kind) => kind !== onto)].filter((kind) => kinds.includes(kind));
		const target = this.middleFor(onto);
		const all = await Promise.all(
			ordered.map(async (kind) => {
				const own = this.middleFor(kind);
				const gap = own && target && kind !== onto ? subtract(target, own) : null;
				const groups = await this.brandGroups(brand, kind);
				if (!gap) return groups;
				return inBatches(groups, PRODUCT_BATCH, (batch) =>
					batch.map(({ product, curves }) => ({ product, curves: curves.map((curve) => ({ ...curve, values: leveled(curve.values.map((value, index) => value + gap[index])) })) })),
				);
			}),
		);
		return all.flat();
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

	/** The average of a product's measurements that have a DF, as an item to add. `as` draws it
	 *  as another kind of headphone than the database files it as, for one filed wrong. */
	async productItem(product: ProductDetail, measurements: MeasurementInfo[], as: HeadphoneKind | null = null): Promise<NewItem> {
		const curves = inAverage(await this.leveled(withDf(measurements), this.library.convertToReference, false, as));
		const ownNote = as ? `The average of ${plural(curves.length, 'measurement')}, drawn as ${as === 'iem' ? 'in-ears' : 'headphones'}: each keeps its DF where that converts for them, and otherwise takes the one its curve looks most like` : undefined;
		return this.item(productName(product), curves.map((curve) => [curve]), null, averageOf, ownNote, as);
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
			return { curves, average: smoothed(productAverageOf(leveled)), of: plural(curves.length, 'measurement') };
		});
	}

	async brandPreview(brand: string, kind: HeadphoneKind, asMeasured = false): Promise<AveragePreview> {
		return this.kept(`brand-${kind}-${brand}-${asMeasured}`, async () => {
			const curves = await inBatches(await this.brandGroups(brand, kind, this.library.convertToReference, asMeasured), PRODUCT_BATCH, (batch) => batch.map(productCurve));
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
		return curves.length ? productAverageOf(curves) : null;
	}

	/** A brand's curve as it's scored: each product's compensatedAverage, then their average. Null
	 *  when none of its products has a DF. */
	async brandCompensatedAverage(brand: string, kind: HeadphoneKind): Promise<number[] | null> {
		const groups = await this.brandGroups(brand, kind, true);
		return groups.length ? this.brandAverageOf(groups.map(({ curves }) => productAverageOf(curves)), kind) : null;
	}

	private async leveled(measurements: MeasurementInfo[], convert = this.library.convertToReference, asMeasured = false, as: HeadphoneKind | null = null): Promise<Leveled[]> {
		if (measurements.length === 0) return [];
		const curves = await this.database.gridCurves(measurements.map((info) => info.measurement));
		// A batch at a time, so a big brand's hundreds don't hold up a frame.
		const indices = curves.map((_, index) => index);
		return inBatches(indices, LEVEL_BATCH, (batch) =>
			batch.map((index) => {
				const curve = curves[index];
				const { values, df, kind } = as && as !== curve.kind ? { ...curve, df: this.dfAs(curve.values, curve.df, as), kind: as } : curve;
				return { info: measurements[index], df, kind, values: this.dfs.takeOff(values, asMeasured ? null : df, kind, convert) };
			}),
		);
	}

	/** The DF a raw measurement takes off drawn as `kind`: its own when that converts for `kind`,
	 *  or is the reference, else the one its curve looks most like as `kind`. */
	private dfAs(values: number[], df: string | null, kind: HeadphoneKind): string | null {
		if (df && this.dfs.readsAsReference(df, kind)) return df;
		const guess = this.database.guessCurve(DISPLAY_GRID, values, CATEGORY_OF_KIND[kind]).guesses.find((each) => 'id' in each);
		return guess && 'id' in guess ? guess.id : df;
	}

	/** One line from groups of curves: each group averaged, then the groups by `combine`. For a
	 *  product each group is one measurement. */
	private async item(name: string, groups: Leveled[][], products: number | null, combine = averageOf, ownNote?: string, kind: HeadphoneKind | null = null): Promise<NewItem> {
		const curves = groups.flat();
		if (curves.length === 0) throw new Error('none of its measurements has a DF');
		// Its rig, kind and coupling come from its first measurement, read in full.
		const { curve: first } = await this.measurementCurve(curves[0].info, name);
		const groupAverages = groups.map(productAverageOf);
		const convert = this.library.convertToReference;
		const convertedDfs = curves.flatMap(({ df, kind }) => (convert && df && this.dfs.conversion(df, kind) ? [df] : []));
		const average: AverageOf = {
			measurements: curves.length,
			products,
			converted: [...new Set(convertedDfs)].map((df) => ({ df, count: convertedDfs.filter((each) => each === df).length })),
		};
		const meta: CurveMeta = { ...first.meta, ...(kind ? { kind } : {}), name, rig: 'other', domain: 'compensated', channel: 'average', source: '', measurer: '', date: '' };
		const what = products === null ? plural(curves.length, 'measurement') : plural(products, 'product');
		const convertedNote = convertedDfs.length ? `, ${convertedDfs.length} of them converted to the B&K 5128` : '';
		const leaning = products === null ? '' : ', leaning at each frequency toward where most of them agree';
		const note = ownNote ?? `The average of ${what}${leaning}, each measurement with its own DF off${convertedNote}`;
		const compensated: Curve = { frequencies: [...DISPLAY_GRID], values: combine(groupAverages), meta, history: [] };
		const df = mostCommonDf(curves);
		const source: LoadedCurve = { curve: df ? this.dfs.putOn(compensated, df, convert) : compensated, note, warnings: [] };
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

/** Moved onto another middle, a curve is leveled again, as every curve is. */
function leveled(values: number[]): number[] {
	return shift(values, -levelOf(values));
}

function zeros(): number[] {
	return DISPLAY_GRID.map(() => 0);
}

/** A curve against a middle, put back on it. */
function shiftOnto(relative: number[], middle: number[] | null): number[] {
	return middle ? relative.map((value, index) => value + middle[index]) : relative;
}

function smoothed(values: number[]): number[] {
	return applySmoothing(values, DEFAULT_SMOOTHING);
}
