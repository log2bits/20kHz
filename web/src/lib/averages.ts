// Averages of database curves: a product's measurements, or a brand's products, as one line
// with the band they span around it. Each curve has its DF taken off, converted to the 5128
// when that's on, and is leveled first, so rigs and loudness line up.

import { averageCurves } from './core';
import { applySmoothing, averageOf, DISPLAY_GRID, levelOf, resample, shift, subtract } from './curveMath';
import { productName, withDf, type MeasurementDb, type MeasurementInfo, type ProductDetail } from './database.svelte';
import { DEFAULT_SMOOTHING, NO_COMPENSATION, type AverageOf, type Library, type NewItem } from './library.svelte';
import type { LoadedCurve } from './loading';
import { plural } from './numberText';
import { spreadOf, type Spread } from './spread';
import type { Curve, CurveMeta, DeviceKind } from './types';

/** A product's band runs from its lowest measurement to its highest. */
const PRODUCT_SPREAD = 1;
/** A brand's band holds the middle 80% of its products, since the oddest few of dozens would
 *  stretch it past what the brand sounds like. */
const BRAND_SPREAD = 0.8;
const PERCENT = 100;

/** What an average's band shows, in a sentence. */
export function spreadText(average: AverageOf): string {
	return average.products === null
		? 'The band runs from its lowest measurement to its highest'
		: `The band holds the middle ${Math.round(BRAND_SPREAD * PERCENT)}% of its products`;
}

/** One measurement on the display grid, DF off and leveled, with what it came from. */
interface Leveled {
	info: MeasurementInfo;
	values: number[];
	df: string | null;
	meta: CurveMeta;
}

/** What hovering a product or brand draws: its average, the band around it, and for a
 *  product, each measurement, to pick one out under the pointer. */
export interface AveragePreview {
	measurements: { measurement: number; values: number[] }[];
	/** Null when there's one curve, which is drawn instead. */
	average: number[] | null;
	spread: Spread | null;
	/** How many curves the average is of, like "28 measurements" or "140 products". */
	of: string;
}

export class Averages {
	private previews = new Map<string, AveragePreview>();

	constructor(
		private database: MeasurementDb,
		private library: Library,
	) {}

	/** One measurement's curve, left and right averaged, with the id of the DF it comes off by. */
	async measurementCurve(info: MeasurementInfo, name: string): Promise<{ curve: Curve; df: string | null; channelCount: number }> {
		const { channels, df } = await this.database.curves(info.measurement);
		const curve = channels.length > 1 ? averageCurves(channels) : channels[0];
		curve.meta = { ...channels[0].meta, name, channel: channels.length > 1 ? 'average' : channels[0].meta.channel };
		return { curve, df, channelCount: channels.length };
	}

	/** The average of a product's measurements that have a DF, as an item to add. */
	async productItem(product: ProductDetail, measurements: MeasurementInfo[]): Promise<NewItem> {
		const name = productName(product);
		const curves = await this.leveled(withDf(measurements), name);
		return this.item(name, curves.map((curve) => [curve]), PRODUCT_SPREAD, null);
	}

	/** The average of a brand's products, each its measurements' average first. */
	async brandItem(brand: string, kind: DeviceKind): Promise<NewItem> {
		const groups = await this.brandGroups(brand, kind);
		return this.item(brand, groups, BRAND_SPREAD, groups.length);
	}

	/** A product as hovering draws it. Kept, so hovering back over one is instant. */
	async productPreview(product: ProductDetail): Promise<AveragePreview> {
		return this.kept(`product-${product.product}`, async () => {
			const curves = await this.leveled(withDf(product.measurement_list), productName(product));
			const values = curves.map((curve) => curve.values);
			return {
				measurements: curves.map(({ info }, index) => ({ measurement: info.measurement, values: smoothed(values[index]) })),
				...this.averageAndSpread(values, PRODUCT_SPREAD),
				of: plural(curves.length, 'measurement'),
			};
		});
	}

	async brandPreview(brand: string, kind: DeviceKind): Promise<AveragePreview> {
		return this.kept(`brand-${kind}-${brand}`, async () => {
			const productAverages = (await this.brandGroups(brand, kind)).map((group) => averageOf(group.map((curve) => curve.values)));
			const of = plural(productAverages.length, 'product');
			// A brand with one product is drawn as that product's average, with no band.
			if (productAverages.length === 1) return { measurements: [], average: smoothed(productAverages[0]), spread: null, of };
			return { measurements: [], ...this.averageAndSpread(productAverages, BRAND_SPREAD), of };
		});
	}

	private async kept(key: string, make: () => Promise<AveragePreview>): Promise<AveragePreview> {
		const fullKey = `${key}-${this.library.convertToReference}`;
		const kept = this.previews.get(fullKey);
		if (kept) return kept;
		const made = await make();
		this.previews.set(fullKey, made);
		return made;
	}

	private averageAndSpread(curves: number[][], share: number): Pick<AveragePreview, 'average' | 'spread'> {
		if (curves.length < 2) return { average: null, spread: null };
		const spread = spreadOf(curves, share);
		return { average: smoothed(averageOf(curves)), spread: { upper: smoothed(spread.upper), lower: smoothed(spread.lower) } };
	}

	/** Each of a brand's products with a DF on at least one measurement, as its leveled curves. */
	private async brandGroups(brand: string, kind: DeviceKind): Promise<Leveled[][]> {
		const products = this.database.brandProducts(brand, kind).flatMap((summary) => this.database.product(summary.product) ?? []);
		const groups = await Promise.all(products.map((product) => this.leveled(withDf(product.measurement_list), productName(product))));
		return groups.filter((group) => group.length > 0);
	}

	private async leveled(measurements: MeasurementInfo[], name: string): Promise<Leveled[]> {
		const convert = this.library.convertToReference;
		return Promise.all(
			measurements.map(async (info) => {
				const { curve, df } = await this.measurementCurve(info, name);
				return { info, df, meta: curve.meta, values: this.withoutDf(curve, df, convert) };
			}),
		);
	}

	/** A curve on the display grid with its DF off, leveled from 200 Hz to 2 kHz. */
	private withoutDf(curve: Curve, df: string | null, convert: boolean): number[] {
		const field = df ? this.library.compensationCurve(df, curve.meta.kind, convert) : null;
		const values = resample(curve.frequencies, curve.values);
		const compensated = field ? subtract(values, resample(field.frequencies, field.values)) : values;
		return shift(compensated, -levelOf(compensated));
	}

	/** One line from groups of curves: each group averaged, then the groups, with the band the
	 *  group averages span. For a product each group is one measurement. */
	private item(name: string, groups: Leveled[][], spreadShare: number, products: number | null): NewItem {
		const curves = groups.flat();
		if (curves.length === 0) throw new Error('none of its measurements has a DF');
		const groupAverages = groups.map((group) => averageOf(group.map((curve) => curve.values)));
		const convert = this.library.convertToReference;
		const convertedDfs = curves.flatMap(({ df, meta }) => (convert && df && this.library.conversionAfter(df, meta.kind) ? [df] : []));
		const onReference = ({ df, meta }: Leveled) =>
			(df !== null && df === this.library.referenceDfOf(meta.kind)) || Boolean(convert && df && this.library.conversionAfter(df, meta.kind));
		const average: AverageOf = {
			measurements: curves.length,
			products,
			sites: new Set(curves.map(({ info }) => info.site)).size,
			converted: [...new Set(convertedDfs)].map((df) => ({ df, count: convertedDfs.filter((each) => each === df).length })),
			inReference: curves.every(onReference),
			spread: groupAverages.length > 1 ? spreadOf(groupAverages, spreadShare) : null,
		};
		const meta: CurveMeta = { ...curves[0].meta, name, rig: 'other', domain: 'compensated', channel: 'average', source: '', measurer: '', date: '' };
		const what = products === null ? plural(curves.length, 'measurement') : plural(products, 'product');
		const convertedNote = convertedDfs.length ? `, ${convertedDfs.length} of them converted to the B&K 5128` : '';
		const note = `The average of ${what}, each measurement with its own DF off${convertedNote}`;
		const source: LoadedCurve = { curve: { frequencies: [...DISPLAY_GRID], values: averageOf(groupAverages), meta, history: [] }, note, warnings: [] };
		return { kind: 'curve', name: `${name}, ${what}`, source, df: NO_COMPENSATION, average };
	}
}

function smoothed(values: number[]): number[] {
	return applySmoothing(values, DEFAULT_SMOOTHING);
}
