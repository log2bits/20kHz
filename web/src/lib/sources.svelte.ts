// Where curves come from: the search's entries, the measurement database, and files. Each
// adds to the library with its DF picked and its source credited.

import { compensationEntries, databaseTargetEntries, type CatalogEntry } from './catalog';
import { deviceMode } from './deviceMode.svelte';
import { averageCurves } from './core';
import { applySmoothing, averageOf, DISPLAY_GRID, levelOf, resample, shift, subtract } from './curveMath';
import {
	dfStatus,
	targetDfStatus,
	databaseDfId,
	type DatabaseModel,
	type DfGuess,
	MeasurementDb,
	productName,
	type MeasurementInfo,
	type ProductCategory,
	type ProductDetail,
	type ProductSummary,
} from './database.svelte';
import { plural } from './numberText';
import { DEFAULT_SMOOTHING, NO_COMPENSATION, type Library, type LibraryItem, type NewItem } from './library.svelte';
import { curveFromFiles, fetchCurve, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Setup } from './setup.svelte';
import type { Curve, CurveMeta, DeviceKind, NamedCurve, RigConversion } from './types';
import type { ResponseModel } from './responseEstimate';

const PERCENT = 100;
/** An upload whose kind of headphone is at least this likely to be another than the open
 *  workspace's gets a prompt to move it. Held out by site, products the guesser called 80 to
 *  90% in-ear were in-ears 96% of the time. */
const KIND_PROMPT_SHARE = 0.8;
/** A guess is never shown as 100% sure, since even its surest guesses miss sometimes. */
const MAX_SHOWN_PERCENT = 99;

/** An upload that looks like it's from another kind of headphone than the workspace it's in. */
export type UploadKind = { itemId: string; source: LoadedCurve; looksLike: ProductCategory; sureness: number };

/** The search id of a database measurement, so the list knows it's on the graph. */
export function databaseEntryId(measurement: number): string {
	return `db-${measurement}`;
}

/** A product's measurements as the graph draws them, for a look before adding any. */
export interface ProductPreview {
	product: number;
	measurements: { measurement: number; values: number[] }[];
	/** What adding the product puts on the graph. Null when it has one usable measurement. */
	average: number[] | null;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Sources {
	/** Everything the search can find besides database products. */
	catalog = $state.raw<CatalogEntry[]>([]);
	/** Search entries and measurements being fetched. */
	loading = $state<string[]>([]);
	/** The headphone measurement database. */
	readonly database = new MeasurementDb();
	/** The database's targets and bounds, every DF, then the static index. */
	readonly searchEntries = $derived.by(() => [
		...databaseTargetEntries(this.database.targets, (index) => this.database.dfId(index)),
		...compensationEntries(this.setup.compensations),
		...this.catalog,
	]);

	private previews = new Map<string, ProductPreview>();

	/** The last upload, when its shape says it's from another kind of headphone than the open
	 *  workspace's, and how sure that is in percent. */
	uploadKind = $state<UploadKind | null>(null);

	/** The search id of the preference bounds the device mode put on the graph. */
	private preferenceBoundsId: string | null = null;

	constructor(
		private library: Library,
		private setup: Setup,
	) {}

	/** The likeliest DF for a curve item, from the shape of its raw curve. Null until the
	 *  database loads, and in raw mode. */
	guessDf(item: LibraryItem): DfGuess | null {
		return this.dfGuesses(item)[0] ?? null;
	}

	/** Every guess for a curve item, as the device mode's kind of headphone, likeliest first.
	 *  Empty until the database loads, and in raw mode. */
	dfGuesses(item: LibraryItem): DfGuess[] {
		const category = deviceMode.category;
		if (item.kind !== 'curve' || this.database.status !== 'ready' || !category) return [];
		const { frequencies, values } = item.source.curve;
		return this.database.guessCurve(frequencies, values, category).guesses;
	}

	/** The DF for an uploaded curve from the likeliest guess, or null when it looks like
	 *  neither a measurement nor a target. */
	private dfFromGuess(guess: DfGuess | undefined): Pick<NewItem & { kind: 'curve' }, 'df' | 'dfStatus'> | null {
		if (!guess || guess.looks === 'unknown') return null;
		const sureness = Math.round(guess.probability * PERCENT);
		const df = 'id' in guess ? guess.id : NO_COMPENSATION;
		const what = guess.looks === 'target' || guess.looks === 'compensated_target' ? 'target' : 'measurement';
		const text =
			'id' in guess
				? `Guessed DF, ${sureness}% sure. A file doesn't say its rig, so an analysis of its shape picked one, and says it's a ${what}. Check it in its settings.`
				: `Guessed, ${sureness}% sure. An analysis of its shape says this file is a ${what} that's already compensated. Check it in its settings.`;
		return { df, dfStatus: { kind: 'guessed', sureness, text, df } };
	}

	/** Adds a curve from the user's files to the workspace that's open, with its DF guessed as
	 *  this workspace's kind of headphone. When it looks like another kind, `uploadKind` says so. */
	addUpload(source: LoadedCurve): void {
		const kind = deviceMode.deviceKind;
		if (kind) source.curve.meta.kind = kind;
		const category = deviceMode.category;
		const ready = this.database.status === 'ready';
		const { guesses, kind: shares } = ready ? this.database.guessCurve(source.curve.frequencies, source.curve.values, category) : { guesses: [], kind: null };
		const item = this.library.add({ kind: 'curve', name: source.curve.meta.name, source, ...(category ? this.dfFromGuess(guesses[0]) : null) });
		this.library.openId = item.id;
		this.uploadKind = null;
		const likelier = shares && ((Object.keys(shares) as ProductCategory[]).find((each) => shares[each] >= KIND_PROMPT_SHARE) ?? null);
		if (likelier && likelier !== category) {
			this.uploadKind = { itemId: item.id, source, looksLike: likelier, sureness: Math.min(MAX_SHOWN_PERCENT, Math.round(shares![likelier] * PERCENT)) };
		}
	}

	/** Puts the preference bounds for `category` on the graph, and takes off the ones an
	 *  earlier mode put there. Bounds taken off by hand stay off until the mode changes. */
	showPreferenceBounds(category: ProductCategory | null): void {
		const previous = this.preferenceBoundsId;
		const bounds = category && this.database.targets.find((target) => target.kind === 'bounds' && target.category === category);
		const entry = bounds ? this.searchEntries.find((each) => each.databaseTarget === bounds.target) : undefined;
		this.preferenceBoundsId = entry?.id ?? null;
		if (previous === this.preferenceBoundsId) return;
		const shown = this.library.items.find((item) => previous !== null && item.catalogId === previous);
		if (shown) this.library.remove(shown.id);
		if (entry && !this.library.isAdded(entry.id)) void this.addEntry(entry);
	}

	/** Puts the preference bounds for `category` on the graph, unless they're on it already. */
	addPreferenceBounds(category: ProductCategory): void {
		const bounds = this.database.targets.find((target) => target.kind === 'bounds' && target.category === category);
		const entry = bounds && this.searchEntries.find((each) => each.databaseTarget === bounds.target);
		if (entry && !this.library.isAdded(entry.id)) void this.addEntry(entry);
	}

	/** Loads the database, adds its DFs and conversions to the DF list and hands its models of
	 *  what products measure like to the library. */
	async loadDatabase(): Promise<void> {
		await this.database.load();
		this.addDatabaseDfs();
		this.addRigConversions();
		const { iem, headphones } = this.database.models;
		this.library.responseModels = { iem: iem && modelOnGrid(iem), headphones: headphones && modelOnGrid(headphones) };
		this.library.sync();
	}

	/** A database DF that matches a built-in only adds who publishes it to the built-in's note. */
	private addDatabaseDfs(): void {
		const added: NamedCurve[] = [];
		for (const df of this.database.diffuseFields) {
			const builtin = this.setup.compensations.find((compensation) => compensation.id === df.builtin);
			if (builtin) {
				if (df.credit) builtin.note = `${builtin.note} ${df.credit}.`;
				builtin.measurements = df.measurements;
				continue;
			}
			const curve = { ...df.points, meta: { ...df.points.meta, kind: df.category === 'headphones' ? 'over_ear' : 'iem' } } as Curve;
			added.push({ id: databaseDfId(df), name: df.name, note: `${df.credit}.`, measurements: df.measurements, curve });
		}
		this.setup.compensations = [...this.setup.compensations, ...added];
	}

	private addRigConversions(): void {
		this.setup.conversions = this.database.rigConversions.flatMap((conversion): RigConversion[] => {
			const from = this.database.dfId(conversion.from);
			const to = this.database.dfId(conversion.to);
			return from && to ? [{ category: conversion.category, from, to, products: conversion.products, curve: conversion.points }] : [];
		});
	}

	/** Runs `work` with `id` marked as loading. A failure goes to the library's error line. Work
	 *  adds through the `add` it's handed, which drops the curve if the mode changed while it
	 *  loaded, so a curve only lands in the workspace it was asked for in. */
	private async fetching<T>(id: string, label: string, work: (add: (item: NewItem) => void) => Promise<T>): Promise<T | undefined> {
		if (this.loading.includes(id)) return undefined;
		const mode = deviceMode.current;
		const add = (item: NewItem) => {
			if (deviceMode.current === mode) this.library.add(item);
		};
		this.library.error = '';
		this.loading = [...this.loading, id];
		try {
			return await work(add);
		} catch (error) {
			this.library.error = `${label}: ${errorText(error)}`;
			return undefined;
		} finally {
			this.loading = this.loading.filter((loading) => loading !== id);
		}
	}

	/** Pick one file, or two for left and right, which get averaged into one curve. A file
	 *  doesn't say its rig, so the DF guesser picks one, and whether it's an IEM, from its shape. */
	async addFiles(files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		this.library.error = '';
		try {
			this.addUpload(await curveFromFiles(files));
		} catch (error) {
			this.library.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	async addBounds(upperFiles: FileList | File[], lowerFiles: FileList | File[]): Promise<void> {
		this.library.error = '';
		try {
			const [upper, lower] = await Promise.all([curveFromFiles(upperFiles), curveFromFiles(lowerFiles)]);
			this.library.add({ kind: 'bounds', name: `${upper.curve.meta.name} bounds`, upper, lower });
		} catch (error) {
			this.library.error = errorText(error);
		}
	}

	/** A DF of the user's own for one item. */
	async uploadDf(id: string, files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		try {
			this.library.setCustomDf(id, await curveFromFiles(files));
		} catch (error) {
			this.library.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	/** Adds a search result, with its DF picked and its source credited. */
	async addEntry(entry: CatalogEntry): Promise<void> {
		await this.fetching(entry.id, entry.name, async (add) => {
			const credited = (loaded: LoadedCurve): LoadedCurve => {
				const meta = loaded.curve.meta;
				Object.assign(meta, { name: entry.name, source: entry.source ?? meta.source, measurer: entry.measurer ?? meta.measurer });
				if (entry.rig) meta.rig = entry.rig;
				if (entry.deviceKind) meta.kind = entry.deviceKind;
				return loaded;
			};
			const link = entry.url ? { label: entry.source ?? entry.name, url: entry.url } : null;
			// Raw takes no DF off anything.
			const df = deviceMode.current === 'raw' ? NO_COMPENSATION : (entry.df ?? NO_COMPENSATION);
			const fromEntry = { name: entry.name, catalogId: entry.id, df, link };
			if (entry.databaseTarget !== undefined) {
				const { curves, df } = this.database.targetCurves(entry.databaseTarget);
				const loaded = curves.map((curve) => credited({ curve, note: entry.source ?? '', warnings: [] }));
				const target = this.database.targets.find((target) => target.target === entry.databaseTarget);
				const dfOrNone = df ?? NO_COMPENSATION;
				const fromDatabase = { ...fromEntry, df: dfOrNone, dfStatus: target ? { ...targetDfStatus(target), df: dfOrNone } : null };
				if (entry.kind === 'bounds') add({ ...fromDatabase, kind: 'bounds', upper: loaded[0], lower: loaded[1] });
				else add({ ...fromDatabase, kind: 'curve', source: loaded[0] });
			} else if (entry.kind === 'bounds') {
				const [upper, lower] = await Promise.all([fetchCurve([entry.upper!]), fetchCurve([entry.lower!])]);
				add({ ...fromEntry, kind: 'bounds', upper: credited(upper), lower: credited(lower) });
			} else if (entry.kind === 'compensation') {
				const compensation = this.setup.compensations.find((compensation) => compensation.id === entry.compensationId);
				if (!compensation) throw new Error(`${entry.name} isn't in the DF list`);
				const source = { curve: structuredClone($state.snapshot(compensation.curve)) as Curve, note: compensation.note ?? '', warnings: [] };
				add({ name: entry.name, catalogId: entry.id, kind: 'curve', source: credited(source) });
			} else {
				add({ ...fromEntry, kind: 'curve', source: credited(await fetchCurve(entry.files ?? [])) });
			}
		});
	}

	/** One measurement's curve, left and right averaged, with the id of the DF it comes off by. */
	private async measurementCurve(info: MeasurementInfo, name: string): Promise<{ curve: Curve; df: string | null; channelCount: number }> {
		const { channels, df } = await this.database.curves(info.measurement);
		const curve = channels.length > 1 ? averageCurves(channels) : channels[0];
		curve.meta = { ...channels[0].meta, name, channel: channels.length > 1 ? 'average' : channels[0].meta.channel };
		return { curve, df, channelCount: channels.length };
	}

	/** One measurement from the database, left and right averaged, credited to who made it. */
	private async measurementItem(product: ProductSummary, info: MeasurementInfo): Promise<NewItem> {
		const name = `${productName(product)}${info.sample ? `, ${info.sample}` : ''} (${info.measurer})`;
		const { curve, df, channelCount } = await this.measurementCurve(info, name);
		const averaged = channelCount > 1 || info.average;
		const note = `${info.label}${averaged ? ', left and right averaged' : ''}`;
		return {
			kind: 'curve',
			name,
			catalogId: databaseEntryId(info.measurement),
			df: df ?? NO_COMPENSATION,
			dfStatus: { ...dfStatus(info), df: df ?? NO_COMPENSATION },
			measured: true,
			link: { label: info.site, url: info.url },
			source: { curve, note, warnings: [] },
		};
	}

	async addMeasurement(product: ProductSummary, info: MeasurementInfo): Promise<void> {
		const id = databaseEntryId(info.measurement);
		if (this.library.isAdded(id)) return;
		await this.fetching(id, productName(product), async (add) => add(await this.measurementItem(product, info)));
	}

	/** A product's measurements as one curve, their average. Each comes off by its own DF,
	 *  converted to the 5128 when that's on, and is leveled first, so rigs and loudness line up. */
	async addAverage(product: ProductSummary, measurements: MeasurementInfo[]): Promise<void> {
		const name = productName(product);
		await this.fetching(`average-${product.product}`, name, async (add) => {
			const used = averageable(measurements);
			const curves = await Promise.all(used.map((info) => this.measurementCurve(info, name)));
			const convert = this.library.convertToReference;
			const average = averageOf(curves.map(({ curve, df }) => this.leveledWithoutDf(curve, df, convert)));
			const convertedDfs = curves.flatMap(({ curve, df }) => (convert && df && this.library.conversionAfter(df, curve.meta.kind) ? [df] : []));
			const onReference = (df: string | null, kind: DeviceKind) => df !== null && df === this.library.referenceDfOf(kind);
			const inReference = curves.every(({ curve, df }) => onReference(df, curve.meta.kind) || Boolean(convert && df && this.library.conversionAfter(df, curve.meta.kind)));
			const converted = [...new Set(convertedDfs)].map((df) => ({ df, count: convertedDfs.filter((each) => each === df).length }));
			const meta: CurveMeta = { ...curves[0].curve.meta, rig: 'other', domain: 'compensated', channel: 'average', source: '', measurer: '', date: '' };
			const convertedNote = convertedDfs.length ? `, ${convertedDfs.length} of them converted to the B&K 5128` : '';
			const note = `The average of ${plural(used.length, 'measurement')}, each with its own DF off${convertedNote}`;
			const source: LoadedCurve = { curve: { frequencies: [...DISPLAY_GRID], values: average, meta, history: [] }, note, warnings: [] };
			add({ kind: 'curve', name: `${name}, ${plural(used.length, 'measurement')}`, source, df: NO_COMPENSATION, average: { measurements: used.length, sites: new Set(used.map((info) => info.site)).size, converted, inReference } });
		});
	}

	/** Every measurement of a product as the graph would draw it, DF off, leveled and smoothed,
	 *  with the average that adding the product puts on the graph. Kept per product, so hovering
	 *  back over one is instant. */
	async previewOf(product: ProductDetail): Promise<ProductPreview> {
		const convert = this.library.convertToReference;
		const key = `${product.product}-${convert}`;
		const kept = this.previews.get(key);
		if (kept) return kept;
		const name = productName(product);
		const curves = await Promise.all(product.measurement_list.map((info) => this.measurementCurve(info, name)));
		const leveled = curves.map(({ curve, df }) => this.leveledWithoutDf(curve, df, convert));
		const used = new Set(averageable(product.measurement_list).map((info) => info.measurement));
		const averaged = leveled.filter((_, index) => used.has(product.measurement_list[index].measurement));
		const smoothed = (values: number[]) => applySmoothing(values, DEFAULT_SMOOTHING);
		const preview: ProductPreview = {
			product: product.product,
			measurements: leveled.map((values, index) => ({ measurement: product.measurement_list[index].measurement, values: smoothed(values) })),
			average: averaged.length > 1 ? smoothed(averageOf(averaged)) : null,
		};
		this.previews.set(key, preview);
		return preview;
	}

	/** A curve on the display grid with its DF off, leveled from 200 Hz to 2 kHz. */
	private leveledWithoutDf(curve: Curve, df: string | null, convert: boolean): number[] {
		const field = df ? this.library.compensationCurve(df, curve.meta.kind, convert) : null;
		const values = resample(curve.frequencies, curve.values);
		const compensated = field ? subtract(values, resample(field.frequencies, field.values)) : values;
		return shift(compensated, -levelOf(compensated));
	}

	/** A product's one usable measurement, or the average of the usable ones. */
	async addProduct(product: ProductSummary): Promise<void> {
		const detail = this.database.product(product.product);
		if (!detail) return;
		const usable = averageable(detail.measurement_list);
		if (usable.length === 1) await this.addMeasurement(detail, usable[0]);
		else await this.addAverage(detail, detail.measurement_list);
	}

	async loadExample(example: Example): Promise<void> {
		this.library.error = '';
		try {
			const measurement = await fetchExampleCurve(example.measurement);
			const df = example.compensation ?? NO_COMPENSATION;
			const target = await fetchExampleCurve([example.target]);
			const goal: NewItem = { kind: 'curve', name: target.curve.meta.name, df, source: target };
			this.setup.chooseProfile(example.profile);
			const [measurementItem, goalItem] = this.library.replaceAll([{ kind: 'curve', name: measurement.curve.meta.name, df, source: measurement }, goal], {});
			this.library.setEq({ measurementId: measurementItem.id, targetId: goalItem.id });
		} catch (error) {
			this.library.error = errorText(error);
		}
	}
}

/** The measurements to average: those with a DF, since raw curves from different rigs don't
 *  line up. All of them when none has one. */
export function averageable(measurements: MeasurementInfo[]): MeasurementInfo[] {
	const compensated = measurements.filter((info) => info.compensation !== 'none');
	return compensated.length > 0 ? compensated : measurements;
}

/** A database model on the display grid. */
function modelOnGrid(model: DatabaseModel): ResponseModel {
	const onGrid = (curve: Curve) => resample(curve.frequencies, curve.values);
	return { mean: onGrid(model.mean), betweenSd: onGrid(model.betweenSd), withinSd: onGrid(model.withinSd) };
}
