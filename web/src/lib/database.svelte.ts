// The packed headphone measurement database built by eq-db-pack. The catalog and shapes load
// with the app, so search and similar products work right away. The 5.4 MB curve file loads
// the first time someone adds a measurement.

import { inBatches } from './yieldToBrowser';
import { MeasurementDatabase } from '../wasm/eq_wasm.js';
import { DISPLAY_GRID } from './curveMath';
import type { Curve, DeviceKind, HeadphoneKind } from './types';
import type { AddedCurves, UpdateHistory } from './updates';

/** A measurement's kind by the number grid_curves' facts give it. */
const KIND_CODES: DeviceKind[] = ['over_ear', 'iem'];

/** `count` numbers of `from` from `start` as a plain array, which the curve math takes. A loop,
 *  since Array.from on a typed array is several times slower. */
function plainArray(from: Float64Array, start: number, count: number): number[] {
	const out = new Array<number>(count);
	for (let index = 0; index < count; index++) out[index] = from[start + index];
	return out;
}

/** One measurement on a grid, its channels averaged, with the DF it comes off by and its kind. */
export interface GridCurve {
	values: number[];
	df: string | null;
	kind: DeviceKind;
}

// The live site sets VITE_DATABASE_URL to where the database is hosted. Dev serves it from public/db.
export const DATABASE_URL = import.meta.env.VITE_DATABASE_URL || `${import.meta.env.BASE_URL}db/`;
const CATALOG_FILE = 'catalog.json.zst';
const SHAPES_FILE = 'shapes.bin.zst';
const TARGETS_FILE = 'targets.bin';
const CURVES_FILE = 'curves.bin';
/** The longest the curves wait for the page to go idle before loading anyway. */
const CURVES_PREFETCH_TIMEOUT_MS = 2000;

export type ProductCategory = 'iem' | 'headphones';
export const KIND_OF_CATEGORY: Record<ProductCategory, HeadphoneKind> = { headphones: 'over_ear', iem: 'iem' };
export const CATEGORY_OF_KIND: Record<HeadphoneKind, ProductCategory> = { over_ear: 'headphones', iem: 'iem' };
/** How a site came by its DF. Target: it states its rig and publishes that rig's DF. Rig: it
 *  states its rig but not a DF for it, so it gets the DF other sites on that rig take off.
 *  Guessed: it doesn't state its rig, so its fingerprint picked one from its curves. None: raw. */
export type Compensation = 'rig' | 'stand_in' | 'guessed' | 'none';

export interface ProductSummary {
	product: number;
	family: number;
	brand: string;
	model: string;
	variant: string;
	category: ProductCategory;
	measurements: number;
}

export interface BrandSummary {
	brand: string;
	products: number;
}

export interface SimilarProduct extends ProductSummary {
	distance_db: number;
}

export interface MeasurementInfo {
	measurement: number;
	site: string;
	site_url: string;
	compensation: Compensation;
	/** How sure the fingerprint was of its DF, in percent. */
	guess_sureness: number;
	/** Why it's far from other people's measurements of the product. Left out of its average. */
	problem?: CurveProblem;
	measurer: string;
	/** The rig's name, like "B&K 5128" or "Unknown". */
	rig: string;
	sample: string;
	/** The name as the source wrote it. */
	label: string;
	url: string;
	left: boolean;
	right: boolean;
	/** One curve the source averaged from left and right. */
	average: boolean;
}

export interface ProductDetail extends ProductSummary {
	measurement_list: MeasurementInfo[];
	/** Products listed under this one, like ANC off or other pads. Left out when there are none. */
	variations?: ProductDetail[];
}

export interface DatabaseTarget {
	target: number;
	/** Its rig's Diffuse Field, by index into the database's DF list. Left out when it's already compensated or no one knows. */
	df?: number;
	/** How it came by `df`. Left out for one that's already compensated. */
	df_source?: 'exact' | 'sites' | 'guessed' | 'compensated' | 'unknown' | 'listed';
	/** The rig it was drawn on, for a well-known target from the hand-made list. */
	rig_label?: string;
	/** Its place in the hand-made order of well-known targets, lowest first. */
	rank?: number;
	/** How sure the fingerprint was of its DF, in percent. */
	guess_sureness?: number;
	/** How many sites publish it. */
	sites?: number;
	name: string;
	kind: 'curve' | 'bounds' | 'spread' | 'population';
	category: ProductCategory;
	credit: string;
	url?: string;
	dev_only?: boolean;
}

/** One measurement's channels, and its DF id with where that came from. */
export interface MeasurementCurves {
	channels: Curve[];
	df: string | null;
	compensation: Compensation;
}

export interface TargetCurves {
	/** One for a target, upper then lower for bounds. */
	curves: Curve[];
	/** The DF id of the rig it was drawn on. Null when it's already compensated. */
	df: string | null;
}

/** One Diffuse Field the database takes off curves. Sites share a few, so each is listed once. */
export interface DatabaseDf {
	index: number;
	name: string;
	category: ProductCategory;
	credit: string;
	/** The app's built-in DF with the same curve, which stands in for it. */
	builtin?: string;
	/** How many measurements take it off. Zero for one only site targets are drawn on. */
	measurements: number;
	points: Curve;
}

/** A conversion to the 5128, with its DFs as indexes into the database's DF list. */
export interface DatabaseRigConversion {
	category: 'iem' | 'headphones';
	from: number;
	to: number;
	products: number;
	points: Curve;
}

/** A database DF's id in the DF list. One that matches a built-in is the built-in. */
export function databaseDfId(df: DatabaseDf): string {
	return df.builtin ?? `db-df-${df.index}`;
}

/** How far to trust a measurement's DF: the site states it, its fingerprint picked it, or no one knows. */
export interface DfStatus {
	kind: 'verified' | 'stand_in' | 'guessed' | 'unknown';
	/** For a guess, how sure it is, in percent. */
	sureness?: number;
	text: string;
}

/** The measurements that can be previewed and averaged. One with no DF can't line up with the
 *  rest, so it can only be added on its own, and waits there for its DF to be picked. */
export function withDf(measurements: MeasurementInfo[]): MeasurementInfo[] {
	return measurements.filter((info) => info.compensation !== 'none');
}

export type CurveProblem = 'bass_loss' | 'bass_excess' | 'treble' | 'other_rig' | 'far_off';

/** Why a measurement is left out of its product's average, as a sentence. */
export function problemText(problem: CurveProblem, category: ProductCategory): string {
	const inEar = category === 'iem';
	switch (problem) {
		case 'bass_loss':
			return `Less bass than other measurements, likely ${inEar ? "an in-ear that didn't seal on the coupler" : "pads that didn't seal on the rig"}. Left out of the average.`;
		case 'bass_excess':
			return `More bass than other measurements, likely a tighter seal or other ${inEar ? 'tips' : 'pads'}. Left out of the average.`;
		case 'treble':
			return `Treble unlike other measurements, likely ${inEar ? 'another insertion depth' : 'another seating on the rig'}. Left out of the average.`;
		case 'other_rig':
			return "Matches other measurements only with another rig's DF, so its DF is likely wrong. Left out of the average.";
		case 'far_off':
			return 'Unlike other measurements all over, likely another version, a faulty unit or the wrong product. Left out of the average.';
	}
}

/** Of a product's measurements, the ones its average is made from: those not far from the
 *  rest, or all of them if every one is. */
export function inAverage<T extends { info: MeasurementInfo }>(curves: T[]): T[] {
	const kept = curves.filter(({ info }) => !info.problem);
	return kept.length ? kept : curves;
}

export function dfStatus(info: MeasurementInfo): DfStatus {
	const rig = info.rig === 'Unknown' ? 'its rig' : `the ${info.rig}`;
	switch (info.compensation) {
		case 'rig':
			return { kind: 'verified', text: `DF for ${rig}, as ${info.site} states.` };
		case 'stand_in':
			return {
				kind: 'stand_in',
				text: `Stand-in DF. ${info.site} states ${rig}, which has no DF of its own.`,
			};
		case 'guessed':
			return {
				kind: 'guessed',
				sureness: info.guess_sureness,
				text: 'DF determined from graph.',
			};
		case 'none':
			return {
				kind: 'unknown',
				text: 'No DF. Pick one to put it on the graph.',
			};
	}
}

export function targetDfStatus(target: DatabaseTarget): DfStatus {
	const sureness = target.guess_sureness ?? 0;
	switch (target.df_source ?? 'compensated') {
		case 'exact':
			return { kind: 'verified', text: 'DF from the target itself.' };
		case 'sites':
			return { kind: 'verified', text: 'DF from the sites that carry it.' };
		case 'listed':
			return { kind: 'verified', text: `DF for the ${target.rig_label ?? 'rig it was drawn on'}.` };
		case 'guessed':
			return target.df === undefined
				? { kind: 'guessed', sureness, text: 'Compensated, determined from graph.' }
				: { kind: 'guessed', sureness, text: 'DF determined from graph.' };
		case 'compensated':
			return { kind: 'verified', text: 'Already compensated.' };
		case 'unknown':
			return {
				kind: 'unknown',
				text: 'No DF. Pick one in its settings.',
			};
	}
}

export interface Totals {
	products: number;
	/** Products by how they're worn. Earbuds count as IEMs. */
	products_by_kind: Record<DeviceKind, number>;
	measurements: number;
	sites: number;
	measurers: number;
}

export function productName(product: ProductSummary): string {
	const name = `${product.brand} ${product.model}`;
	return product.variant ? `${name} (${product.variant})` : name;
}

type Status = 'loading' | 'ready' | 'missing' | 'error';

async function fetchBytes(name: string): Promise<Uint8Array | null> {
	const response = await fetch(DATABASE_URL + name);
	if (!response.ok) return null;
	return new Uint8Array(await response.arrayBuffer());
}

/** What a curve looks like and how likely that is, from 0 to 1: a raw measurement or a target
 *  with a DF from the DF list in it, either of those already compensated, or neither, like a
 *  speaker or an EQ curve. */
export type DfGuess =
	| { looks: 'measurement' | 'target'; id: string; category: ProductCategory; probability: number }
	| { looks: 'compensated_measurement' | 'compensated_target' | 'unknown'; probability: number };

/** How likely a curve is to be from each kind of headphone, from 0 to 1. */
export type KindShares = Record<ProductCategory, number>;

/** Every guess for a curve, likeliest first, and which kind of headphone it looks like. The
 *  kind is null when it's likelier a compensated curve or not a headphone at all. */
export type CurveGuess = { guesses: DfGuess[]; kind: KindShares | null };

/** One output of the database's fingerprint model, as the wasm side writes it. */
type WithDf = { df: number; category: ProductCategory };
type GuessOutput = { measurement: WithDf } | { target: WithDf } | 'compensated_measurement' | 'compensated_target' | 'unknown';

/** Measurements read onto the display grid per batch, between which the page can draw. */
const GRID_BATCH = 16;
/** Display grid curves kept, the most recently used: a few of the biggest brands' worth. */
const GRID_KEPT = 4000;

export class MeasurementDb {
	/** Display grid curves already read, by measurement. Callers only read them. */
	private gridKept = new Map<number, GridCurve>();
	status = $state<Status>('loading');
	totals = $state<Totals | null>(null);
	/** Targets and bounds. Dev-only ones, which can't ship yet, only show on the dev server. */
	targets = $state.raw<DatabaseTarget[]>([]);
	/** Every DF the sites publish, each distinct curve once. */
	diffuseFields = $state.raw<DatabaseDf[]>([]);
	/** What to add after each DF to read like a 5128, per category. */
	rigConversions = $state.raw<DatabaseRigConversion[]>([]);
	/** Each day new measurements came in, and when the database was packed. */
	history = $state.raw<UpdateHistory | null>(null);
	error = $state('');
	private database: MeasurementDatabase | null = null;
	private brandsByKind = new Map<DeviceKind, BrandSummary[]>();
	/** Products and brand lists, kept as they're asked for. They never change, and every row,
	 *  ranking and keystroke asks again, which cost a trip through JSON each time. */
	private details = new Map<number, ProductDetail | null>();
	private productsByBrand = new Map<string, ProductSummary[]>();
	private curvesLoading: Promise<void> | null = null;

	/** Call once the wasm core is loaded. A missing database leaves search to the other entries. */
	async load(): Promise<void> {
		try {
			const [catalog, shapes, targetFile] = await Promise.all([fetchBytes(CATALOG_FILE), fetchBytes(SHAPES_FILE), fetchBytes(TARGETS_FILE)]);
			if (!catalog || !shapes || !targetFile) {
				this.status = 'missing';
				return;
			}
			this.database = new MeasurementDatabase(catalog, shapes, targetFile);
			this.totals = JSON.parse(this.database.totals());
			this.diffuseFields = JSON.parse(this.database.diffuse_fields());
			this.rigConversions = JSON.parse(this.database.rig_conversions());
			this.history = JSON.parse(this.database.updates());
			const targets: DatabaseTarget[] = JSON.parse(this.database.targets());
			const shipped = targets.filter((target) => import.meta.env.DEV || !target.dev_only);
			this.targets = shipped.filter((target) => target.kind !== 'spread' && target.kind !== 'population');
			this.status = 'ready';
			this.prefetchCurves();
		} catch (error) {
			this.error = String(error);
			this.status = 'error';
		}
	}

	/** The first `limit` measurements that came in on `day`, in days since 1970 (UTC). */
	addedOn(day: number, limit: number): AddedCurves {
		if (!this.database) return { count: 0, curves: [] };
		return JSON.parse(this.database.added_on(day, limit));
	}

	/** Products named like `query`, only of `kind` when it's given. An empty query lists every
	 *  product, most measured first. */
	search(query: string, limit: number, kind: DeviceKind | null = null): ProductSummary[] {
		if (!this.database) return [];
		return JSON.parse(this.database.search(query, limit, kind ?? ''));
	}

	/** Every brand with products of `kind`, A to Z. */
	brands(kind: DeviceKind): BrandSummary[] {
		if (!this.database) return [];
		let brands = this.brandsByKind.get(kind);
		if (!brands) {
			brands = JSON.parse(this.database.brands(kind)) as BrandSummary[];
			this.brandsByKind.set(kind, brands);
		}
		return brands;
	}

	/** Every product of one brand and `kind`, A to Z. */
	brandProducts(brand: string, kind: DeviceKind): ProductSummary[] {
		if (!this.database) return [];
		const key = `${kind} ${brand}`;
		let products = this.productsByBrand.get(key);
		if (!products) {
			products = JSON.parse(this.database.brand_products(brand, kind)) as ProductSummary[];
			this.productsByBrand.set(key, products);
		}
		return products;
	}

	product(product: number): ProductDetail | null {
		if (!this.database) return null;
		let detail = this.details.get(product);
		if (detail === undefined) {
			detail = JSON.parse(this.database.product(product)) as ProductDetail | null;
			this.details.set(product, detail);
		}
		return detail;
	}

	similar(product: number, count: number): SimilarProduct[] {
		return this.database ? JSON.parse(this.database.similar(product, count)) : [];
	}

	/** Products of `category` closest to a compensated curve, like one drawn in the app. */
	similarToCurve(frequencies: number[], values: number[], category: ProductCategory, count: number, skipMeasurement?: number): SimilarProduct[] {
		if (!this.database) return [];
		const real = values.map((value, index) => [frequencies[index], value]).filter(([, value]) => Number.isFinite(value));
		if (real.length < 2) return [];
		const json = this.database.similar_to_curve(
			Float64Array.from(real, ([frequency]) => frequency),
			Float64Array.from(real, ([, value]) => value),
			category,
			count,
			skipMeasurement,
		);
		return JSON.parse(json);
	}

	/** Many measurements at once on `at`, as resample would read them, each with its channels
	 *  averaged. One call into the database for all of them, with no JSON on the way. */
	async gridCurves(measurements: number[], at: number[] = DISPLAY_GRID): Promise<GridCurve[]> {
		const database = await this.withCurves();
		const read = (ids: readonly number[]): GridCurve[] => {
			const values = database.grid_curves(Uint32Array.from(ids), Float64Array.from(at));
			const facts = database.measurement_facts(Uint32Array.from(ids));
			return ids.map((_, index) => ({
				values: plainArray(values, index * at.length, at.length),
				df: this.dfId(facts[2 * index] < 0 ? null : facts[2 * index]),
				kind: KIND_CODES[facts[2 * index + 1]],
			}));
		};
		if (at !== DISPLAY_GRID) return read(measurements);
		// On the display grid each is kept, so a brand's preview and its tone read it once, and
		// a big brand's hundreds are read a batch at a time, so the page keeps drawing.
		const missing = [...new Set(measurements.filter((id) => !this.gridKept.has(id)))];
		const made = await inBatches(missing, GRID_BATCH, read);
		missing.forEach((id, index) => this.gridKept.set(id, made[index]));
		const out = measurements.map((id) => {
			const curve = this.gridKept.get(id)!;
			// Back to the end, as the most recent.
			this.gridKept.delete(id);
			this.gridKept.set(id, curve);
			return curve;
		});
		while (this.gridKept.size > GRID_KEPT) this.gridKept.delete(this.gridKept.keys().next().value!);
		return out;
	}

	/** One measurement's left and right curves and its DF, fetching the curve file the first time. */
	async curves(measurement: number): Promise<MeasurementCurves> {
		const database = await this.withCurves();
		const read: { left: Curve | null; right: Curve | null; average: Curve | null; df: number | null; compensation: Compensation } = JSON.parse(
			database.curves(measurement),
		);
		const channels = [read.left, read.right, read.average].filter((curve): curve is Curve => curve !== null);
		return { channels, df: this.dfId(read.df), compensation: read.compensation };
	}

	/** The preference bounds the app scores, draws vs preference and aims the EQ at for
	 *  `category`: the first listed for it in targets.json. The rest are there to look at. */
	preferenceBounds(category: ProductCategory): DatabaseTarget | undefined {
		return this.targets.find((target) => target.kind === 'bounds' && target.category === category);
	}

	/** A target's curve, or bounds' upper then lower, with the DF they come off by. */
	targetCurves(target: number): TargetCurves {
		if (!this.database) throw new Error("The measurement database isn't loaded");
		const read: { curves: Curve[]; df: number | null } = JSON.parse(this.database.target_curves(target));
		return { curves: read.curves, df: this.dfId(read.df) };
	}

	/** What a curve looks like, keeping only the DFs of `category` when there is one. The
	 *  probabilities are calibrated on sites the model never saw. */
	guessCurve(frequencies: number[], values: number[], category: ProductCategory | null): CurveGuess {
		const nothing: CurveGuess = { guesses: [], kind: null };
		if (!this.database) return nothing;
		const real = values.map((value, index) => [frequencies[index], value]).filter(([, value]) => Number.isFinite(value));
		if (real.length < 2) return nothing;
		const read: { guesses: { output: GuessOutput; probability: number }[]; kind: KindShares | null } = JSON.parse(
			this.database.guess_curve(
				Float64Array.from(real, ([frequency]) => frequency),
				Float64Array.from(real, ([, value]) => value),
				category ?? undefined,
			),
		);
		const guesses = read.guesses.flatMap(({ output, probability }): DfGuess[] => {
			if (typeof output === 'string') return [{ looks: output, probability }];
			const [looks, { df, category }] = 'measurement' in output ? (['measurement', output.measurement] as const) : (['target', output.target] as const);
			const id = this.dfId(df);
			return id ? [{ looks, id, category, probability }] : [];
		});
		return { guesses, kind: read.kind };
	}

	/** A DF's id in the DF list, from its index in the database. */
	dfId(index: number | null | undefined): string | null {
		const df = index === null || index === undefined ? undefined : this.diffuseFields[index];
		return df ? databaseDfId(df) : null;
	}

	/** Loads the curves once the page has settled, so the first hover doesn't wait on them. A
	 *  failure is left for the first real use to report. */
	private prefetchCurves(): void {
		const load = () => void this.withCurves().catch(() => {});
		if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: CURVES_PREFETCH_TIMEOUT_MS });
		else setTimeout(load, CURVES_PREFETCH_TIMEOUT_MS);
	}

	private async withCurves(): Promise<MeasurementDatabase> {
		const database = this.database;
		if (!database) throw new Error("The measurement database isn't loaded");
		this.curvesLoading ??= fetchBytes(CURVES_FILE).then((bytes) => {
			if (!bytes) throw new Error("Couldn't load the measurement curves");
			database.attach_curves(bytes);
		});
		try {
			await this.curvesLoading;
		} catch (error) {
			this.curvesLoading = null;
			throw error;
		}
		return database;
	}
}
