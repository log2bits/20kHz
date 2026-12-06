// Where curves come from: the search's entries, the measurement database, and files. Each
// adds to the library with its DF picked and its source credited.

import { compensationEntries, databaseTargetEntries, type CatalogEntry } from './catalog';
import { averageCurves } from './core';
import { averageAndSpread, DISPLAY_GRID, levelOf, resample, shift, subtract } from './curveMath';
import {
	dfStatus,
	targetDfStatus,
	databaseDfId,
	type DfGuess,
	MeasurementDb,
	productName,
	type MeasurementInfo,
	type ProductSummary,
} from './database.svelte';
import { plural } from './numberText';
import { errorOnGrid } from './uncertainty';
import { NO_COMPENSATION, type DfGuessShare, type Library, type LibraryItem, type NewItem } from './library.svelte';
import { curveFromFiles, fetchCurve, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Setup } from './setup.svelte';
import type { Curve, CurveMeta, NamedCurve, RigConversion } from './types';

/** The search id of a database measurement, so the list knows it's on the graph. */
export function databaseEntryId(measurement: number): string {
	return `db-${measurement}`;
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

	constructor(
		private library: Library,
		private setup: Setup,
	) {}

	/** The likeliest DF for a curve item, from the shape of its raw curve. Null until the
	 *  database loads. */
	guessDf(item: LibraryItem): DfGuess | null {
		if (item.kind !== 'curve' || this.database.status !== 'ready') return null;
		const curve = item.source.curve;
		return this.guessesFor(curve)[0] ?? null;
	}

	private guessesFor(curve: Curve): DfGuess[] {
		return this.database.guessDf(curve.frequencies, curve.values, curve.meta.kind === 'iem' ? 'iem' : 'headphones');
	}

	/** For a guessed DF, every DF the guesser thought likely, and already compensated as none. */
	private dfGuessShares(curve: Curve, info: MeasurementInfo): DfGuessShare[] {
		if (info.compensation !== 'guessed') return [];
		return this.guessesFor(curve).flatMap((guess): DfGuessShare[] => {
			if (guess.looks === 'raw') return [{ df: guess.id, probability: guess.probability }];
			return guess.looks === 'compensated' ? [{ df: NO_COMPENSATION, probability: guess.probability }] : [];
		});
	}

	/** Loads the database, adds its DFs and conversions to the DF list and hands its measurement errors to the library. */
	async loadDatabase(): Promise<void> {
		await this.database.load();
		this.addDatabaseDfs();
		this.addRigConversions();
		const { iem, headphones } = this.database.spreads;
		this.library.measurementErrors = { iem: iem && errorOnGrid(iem), headphones: headphones && errorOnGrid(headphones) };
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
			const uncertainty = conversion.uncertainty ? errorOnGrid(conversion.uncertainty) : null;
			return from && to ? [{ category: conversion.category, from, to, products: conversion.products, curve: conversion.points, uncertainty }] : [];
		});
	}

	/** Runs `work` with `id` marked as loading. A failure goes to the library's error line. */
	private async fetching<T>(id: string, label: string, work: () => Promise<T>): Promise<T | undefined> {
		if (this.loading.includes(id)) return undefined;
		this.library.error = '';
		this.loading = [...this.loading, id];
		try {
			return await work();
		} catch (error) {
			this.library.error = `${label}: ${errorText(error)}`;
			return undefined;
		} finally {
			this.loading = this.loading.filter((loading) => loading !== id);
		}
	}

	/** Pick one file, or two for left and right, which get averaged into one curve. */
	async addFiles(files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		this.library.error = '';
		try {
			const source = await curveFromFiles(files);
			const item = this.library.add({ kind: 'curve', name: source.curve.meta.name, source });
			this.library.openId = item.id;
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
		await this.fetching(entry.id, entry.name, async () => {
			const credited = (loaded: LoadedCurve): LoadedCurve => {
				const meta = loaded.curve.meta;
				Object.assign(meta, { name: entry.name, source: entry.source ?? meta.source, measurer: entry.measurer ?? meta.measurer });
				if (entry.rig) meta.rig = entry.rig;
				if (entry.deviceKind) meta.kind = entry.deviceKind;
				return loaded;
			};
			const link = entry.url ? { label: entry.source ?? entry.name, url: entry.url } : null;
			const fromEntry = { name: entry.name, catalogId: entry.id, df: entry.df ?? NO_COMPENSATION, link };
			if (entry.databaseTarget !== undefined) {
				const { curves, df } = this.database.targetCurves(entry.databaseTarget);
				const loaded = curves.map((curve) => credited({ curve, note: entry.source ?? '', warnings: [] }));
				const target = this.database.targets.find((target) => target.target === entry.databaseTarget);
				const dfOrNone = df ?? NO_COMPENSATION;
				const fromDatabase = { ...fromEntry, df: dfOrNone, dfStatus: target ? { ...targetDfStatus(target), df: dfOrNone } : null };
				if (entry.kind === 'bounds') this.library.add({ ...fromDatabase, kind: 'bounds', upper: loaded[0], lower: loaded[1] });
				else this.library.add({ ...fromDatabase, kind: 'curve', source: loaded[0] });
			} else if (entry.kind === 'bounds') {
				const [upper, lower] = await Promise.all([fetchCurve([entry.upper!]), fetchCurve([entry.lower!])]);
				this.library.add({ ...fromEntry, kind: 'bounds', upper: credited(upper), lower: credited(lower) });
			} else if (entry.kind === 'compensation') {
				const compensation = this.setup.compensations.find((compensation) => compensation.id === entry.compensationId);
				if (!compensation) throw new Error(`${entry.name} isn't in the DF list`);
				const source = { curve: structuredClone($state.snapshot(compensation.curve)) as Curve, note: compensation.note ?? '', warnings: [] };
				this.library.add({ name: entry.name, catalogId: entry.id, kind: 'curve', source: credited(source) });
			} else {
				this.library.add({ ...fromEntry, kind: 'curve', source: credited(await fetchCurve(entry.files ?? [])) });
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
			dfGuesses: this.dfGuessShares(curve, info),
			link: { label: info.site, url: info.url },
			source: { curve, note, warnings: [] },
		};
	}

	async addMeasurement(product: ProductSummary, info: MeasurementInfo): Promise<void> {
		const id = databaseEntryId(info.measurement);
		if (this.library.isAdded(id)) return;
		await this.fetching(id, productName(product), async () => this.library.add(await this.measurementItem(product, info)));
	}

	/** A product's measurements as one curve, their average, shaded by how sure it is. Each
	 *  comes off by its own DF, converted to the 5128 when that's on, and is leveled first, so
	 *  rigs and loudness line up. */
	async addAverage(product: ProductSummary, measurements: MeasurementInfo[]): Promise<void> {
		const name = productName(product);
		await this.fetching(`average-${product.product}`, name, async () => {
			const used = averageable(measurements);
			const curves = await Promise.all(used.map((info) => this.measurementCurve(info, name)));
			const convert = this.library.convertToReference;
			const { average, spread } = averageAndSpread(curves.map(({ curve, df }) => this.leveledWithoutDf(curve, df, convert)));
			const convertedDfs = curves.flatMap(({ curve, df }) => (convert && df && this.library.conversionAfter(df, curve.meta.kind) ? [df] : []));
			const converted = [...new Set(convertedDfs)].map((df) => ({ df, count: convertedDfs.filter((each) => each === df).length }));
			const meta: CurveMeta = { ...curves[0].curve.meta, rig: 'other', domain: 'compensated', channel: 'average', source: '', measurer: '', date: '' };
			const convertedNote = convertedDfs.length ? `, ${convertedDfs.length} of them converted to the B&K 5128` : '';
			const note = `The average of ${plural(used.length, 'measurement')}, each with its own DF off${convertedNote}. The shade around it is how sure the average is`;
			// The spread around the average is a population SD. Its sample SD is a little wider.
			const scatter = spread.map((value) => value * Math.sqrt(used.length / Math.max(1, used.length - 1)));
			const source: LoadedCurve = { curve: { frequencies: [...DISPLAY_GRID], values: average, meta, history: [] }, note, warnings: [] };
			const sites = new Set(used.map((info) => info.site)).size;
			this.library.add({ kind: 'curve', name: `${name}, ${plural(used.length, 'measurement')}`, source, df: NO_COMPENSATION, average: { measurements: used.length, sites, converted, scatter } });
		});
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
			const goal: NewItem =
				example.goal.mode === 'bounds_center'
					? { kind: 'bounds', name: 'Bounds', upper: await fetchExampleCurve([example.goal.upper]), lower: await fetchExampleCurve([example.goal.lower]) }
					: await fetchExampleCurve([example.goal.target]).then((target): NewItem => ({ kind: 'curve', name: target.curve.meta.name, df, source: target }));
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
