// Where curves come from: the search's entries, the measurement database, and files. Each
// adds to the library with its DF picked and its source credited.

import { compensationEntries, databaseTargetEntries, type CatalogEntry } from './catalog';
import { averageCurves } from './core';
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
import { tagList } from './expression';
import { NO_COMPENSATION, type Library, type LibraryItem, type NewItem } from './library.svelte';
import { curveFromFiles, fetchCurve, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Setup } from './setup.svelte';
import type { Curve, NamedCurve } from './types';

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
		const category = curve.meta.kind === 'iem' ? 'iem' : 'headphones';
		return this.database.guessDf(curve.frequencies, curve.values, category)[0] ?? null;
	}

	/** Loads the database, adds its DFs to the DF list and hands its measurement spreads to the library. */
	async loadDatabase(): Promise<void> {
		await this.database.load();
		this.addDatabaseDfs();
		const { iem, headphones } = this.database.spreads;
		this.library.spreads = { iem, headphones };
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
			const fromEntry = { name: entry.name, catalogId: entry.id, df: entry.df ?? NO_COMPENSATION };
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

	/** One measurement from the database, left and right averaged, credited to who made it. */
	private async measurementItem(product: ProductSummary, info: MeasurementInfo): Promise<NewItem> {
		const name = `${productName(product)}${info.sample ? `, ${info.sample}` : ''} (${info.measurer})`;
		const { channels, df, compensation } = await this.database.curves(info.measurement);
		const curve = channels.length > 1 ? averageCurves(channels) : channels[0];
		curve.meta = { ...channels[0].meta, name, channel: channels.length > 1 ? 'average' : channels[0].meta.channel };
		const averaged = channels.length > 1 || info.average;
		const dfName = this.database.diffuseFields.find((field) => databaseDfId(field) === df)?.name;
		const rigNote =
			compensation === 'rig' && dfName
				? `. ${info.site} publishes no DF for its rig, so this uses the ${dfName}, which sites on the ${info.rig} take off`
				: compensation === 'guessed' && dfName
					? `. No DF is verified for it, so this uses the ${dfName}, which the guesser picked from this curve at ${info.guess_sureness}% sure`
					: '';
		const note = `${info.label}, from ${info.site}${averaged ? ', left and right averaged' : ''}${rigNote}`;
		return {
			kind: 'curve',
			name,
			catalogId: databaseEntryId(info.measurement),
			df: df ?? NO_COMPENSATION,
			dfStatus: { ...dfStatus(info), df: df ?? NO_COMPENSATION },
			source: { curve, note, warnings: [] },
		};
	}

	async addMeasurement(product: ProductSummary, info: MeasurementInfo): Promise<void> {
		const id = databaseEntryId(info.measurement);
		if (this.library.isAdded(id)) return;
		await this.fetching(id, productName(product), async () => this.library.add(await this.measurementItem(product, info)));
	}

	/** A product's measurements that have a DF, faint, plus an expression averaging them. */
	async addAverage(product: ProductSummary, measurements: MeasurementInfo[]): Promise<void> {
		const name = productName(product);
		await this.fetching(`average-${product.product}`, name, async () => {
			const items = await Promise.all(averageable(measurements).map((info) => this.measurementItem(product, info)));
			const added: LibraryItem[] = items.map((item) => this.library.add({ ...item, display: 'faint' }));
			this.library.add({ kind: 'expression', name: `${name}, average of ${added.length}`, expression: `avg(${tagList(added.map((item) => item.tag))})` });
		});
	}

	/** A product's one usable measurement, or the usable ones faint with their average. */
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
