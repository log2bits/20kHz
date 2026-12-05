// The curves on the graph. Any curve can be shown, hidden, DF compensated, smoothed, or made
// the flat reference the others are drawn against. The EQ picks one as its measurement and
// another as its target.

import { resample, smooth, subtract } from './curveMath';
import { databaseTargetEntries, type CatalogEntry } from './catalog';
import { averageCurves } from './core';
import { MeasurementDb, productName, type MeasurementInfo, type ProductCategory, type ProductSummary } from './database.svelte';
import { curveFromFiles, fetchCurve, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { Curve, Rig } from './types';

export const NO_COMPENSATION = 'none';
export const CUSTOM_COMPENSATION = 'custom';
/** 1/N octave. 0 is no smoothing. */
export const SMOOTHING_CHOICES = [0, 3, 6, 12, 24, 48];
/** Light enough to keep every real feature, enough to take the measurement noise off. */
const DEFAULT_SMOOTHING = 24;

export type BoundsMode = 'bounds_center' | 'keep_shape';

interface ItemCommon {
	id: string;
	name: string;
	color: string;
	visible: boolean;
	/** NO_COMPENSATION, a built-in DF's id or CUSTOM_COMPENSATION. */
	df: string;
	customDf: LoadedCurve | null;
	smoothing: number;
	/** Shifted so it averages 0 dB from 200 Hz to 2 kHz, to line up with the others. */
	leveled: boolean;
	/** The search entry it came from, if any. */
	catalogId: string | null;
}
export interface CurveItem extends ItemCommon {
	kind: 'curve';
	source: LoadedCurve;
}
/** An upper and lower bound, drawn as one shaded band with a dashed center. */
export interface BoundsItem extends ItemCommon {
	kind: 'bounds';
	upper: LoadedCurve;
	lower: LoadedCurve;
}
export type LibraryItem = CurveItem | BoundsItem;
export type ItemSettings = Partial<Pick<ItemCommon, 'name' | 'visible' | 'smoothing' | 'leveled'>>;

/** An item on the display grid, after its DF and smoothing. For bounds, `values` is the center. */
export interface ProcessedItem {
	values: number[];
	upper?: number[];
	lower?: number[];
}

export interface EqChoice {
	measurementId: string | null;
	/** A curve to match, or bounds to land inside. */
	targetId: string | null;
	boundsMode: BoundsMode;
}

const CURVE_COLORS = Array.from({ length: 8 }, (_, index) => `var(--curve-${index + 1})`);
/** Bounds start on gray, so a band doesn't fight the curves inside it. */
const BOUNDS_COLORS = ['var(--center)', ...CURVE_COLORS];
const MADE_BY_EQ = 'Made from the EQ in this app';

/** The search id of a database measurement, so the list knows it's on the graph. */
export function databaseEntryId(measurement: number): string {
	return `db-${measurement}`;
}

/** The built-in DF that fits a database curve's rig. Unknown rigs go by what was measured. */
function databaseDf(rig: Rig, category: ProductCategory): string {
	if (rig === 'bk5128') return '5128';
	if (rig === 'iec711') return 'iem';
	if (rig === 'gras43ag') return 'kemar';
	return category === 'headphones' ? 'kemar' : 'iem';
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Library {
	items = $state<LibraryItem[]>([]);
	eq = $state<EqChoice>({ measurementId: null, targetId: null, boundsMode: 'bounds_center' });
	/** The curve drawn as 0 dB, with every other curve shown relative to it. */
	flatId = $state<string | null>(null);
	/** The item whose settings are open, if any. */
	openId = $state<string | null>(null);
	error = $state('');
	/** Everything the search can find. */
	catalog = $state.raw<CatalogEntry[]>([]);
	/** Search entries being fetched. */
	loading = $state<string[]>([]);
	/** The headphone measurement database. */
	readonly database = new MeasurementDb();
	/** The database's targets and bounds, then everything else the search finds. */
	readonly searchEntries = $derived([...databaseTargetEntries(this.database.targets), ...this.catalog]);
	private nextId = 1;

	constructor(
		private studio: Studio,
		private setup: Setup,
	) {}

	find(id: string | null): LibraryItem | undefined {
		return this.items.find((item) => item.id === id);
	}

	get measurement(): CurveItem | undefined {
		const item = this.find(this.eq.measurementId);
		return item?.kind === 'curve' ? item : undefined;
	}

	get target(): LibraryItem | undefined {
		return this.find(this.eq.targetId);
	}

	/** The DF curve an item is taken off by, or null when it's already compensated. */
	dfCurve(item: LibraryItem): Curve | null {
		if (item.df === CUSTOM_COMPENSATION) return item.customDf?.curve ?? null;
		return this.setup.compensations.find((compensation) => compensation.id === item.df)?.curve ?? null;
	}

	/** An item as drawn: on the display grid, with its DF taken off and smoothed. Not leveled. */
	process(item: LibraryItem): ProcessedItem {
		const df = this.dfCurve(item);
		const dfValues = df ? resample(df.frequencies, df.values) : null;
		const prepare = (curve: Curve) => {
			let values = resample(curve.frequencies, curve.values);
			if (dfValues) values = subtract(values, dfValues);
			return item.smoothing > 0 ? smooth(values, item.smoothing) : values;
		};
		if (item.kind === 'curve') return { values: prepare(item.source.curve) };
		const upper = prepare(item.upper.curve);
		const lower = prepare(item.lower.curve);
		return { values: upper.map((value, index) => (value + lower[index]) / 2), upper, lower };
	}

	private nextColor(palette: string[]): string {
		const used = new Set(this.items.map((item) => item.color));
		return palette.find((color) => !used.has(color)) ?? palette[this.items.length % palette.length];
	}

	private common(name: string, palette: string[]): ItemCommon {
		return {
			id: `curve-${this.nextId++}`,
			name,
			color: this.nextColor(palette),
			visible: true,
			df: NO_COMPENSATION,
			customDf: null,
			smoothing: DEFAULT_SMOOTHING,
			leveled: true,
			catalogId: null,
		};
	}

	private addItem(item: LibraryItem): LibraryItem {
		this.items.push(item);
		this.sync();
		return this.items[this.items.length - 1];
	}

	/** Pick one file, or two for left and right, which get averaged into one curve. */
	async addFiles(files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		this.error = '';
		try {
			const source = await curveFromFiles(files);
			const item = this.addItem({ ...this.common(source.curve.meta.name, CURVE_COLORS), kind: 'curve', source });
			this.openId = item.id;
		} catch (error) {
			this.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	isAdded(entry: CatalogEntry): boolean {
		return this.items.some((item) => item.catalogId === entry.id);
	}

	/** Adds a search result, with its DF picked and its source credited. */
	async addEntry(entry: CatalogEntry): Promise<void> {
		if (this.loading.includes(entry.id)) return;
		this.error = '';
		this.loading = [...this.loading, entry.id];
		try {
			const credited = (loaded: LoadedCurve): LoadedCurve => {
				const meta = loaded.curve.meta;
				Object.assign(meta, { name: entry.name, source: entry.source ?? meta.source, measurer: entry.measurer ?? meta.measurer });
				if (entry.rig) meta.rig = entry.rig;
				if (entry.deviceKind) meta.kind = entry.deviceKind;
				return loaded;
			};
			const fromEntry = { catalogId: entry.id, df: entry.df ?? NO_COMPENSATION };
			if (entry.databaseTarget !== undefined) {
				const loaded = (await this.database.targetCurves(entry.databaseTarget)).map((curve) => credited({ curve, note: entry.source ?? '', warnings: [] }));
				if (entry.kind === 'bounds') {
					this.addItem({ ...this.common(entry.name, BOUNDS_COLORS), ...fromEntry, kind: 'bounds', upper: loaded[0], lower: loaded[1] });
				} else {
					this.addItem({ ...this.common(entry.name, CURVE_COLORS), ...fromEntry, kind: 'curve', source: loaded[0] });
				}
			} else if (entry.kind === 'bounds') {
				const [upper, lower] = await Promise.all([fetchCurve([entry.upper!]), fetchCurve([entry.lower!])]);
				this.addItem({ ...this.common(entry.name, BOUNDS_COLORS), ...fromEntry, kind: 'bounds', upper: credited(upper), lower: credited(lower) });
			} else if (entry.kind === 'compensation') {
				const builtin = this.setup.compensations.find((compensation) => compensation.id === entry.builtinId);
				if (!builtin) throw new Error(`${entry.name} isn't built in`);
				const source = { curve: structuredClone($state.snapshot(builtin.curve)) as Curve, note: builtin.note ?? 'Built in', warnings: [] };
				this.addItem({ ...this.common(entry.name, CURVE_COLORS), catalogId: entry.id, kind: 'curve', source: credited(source) });
			} else {
				const source = credited(await fetchCurve(entry.files ?? []));
				this.addItem({ ...this.common(entry.name, CURVE_COLORS), ...fromEntry, kind: 'curve', source });
			}
		} catch (error) {
			this.error = `${entry.name}: ${errorText(error)}`;
		} finally {
			this.loading = this.loading.filter((id) => id !== entry.id);
		}
	}

	isMeasurementAdded(measurement: number): boolean {
		const id = databaseEntryId(measurement);
		return this.items.some((item) => item.catalogId === id);
	}

	/** Adds one measurement from the database, left and right averaged, credited to who made it. */
	async addMeasurement(product: ProductSummary, info: MeasurementInfo): Promise<void> {
		const id = databaseEntryId(info.measurement);
		if (this.loading.includes(id) || this.isMeasurementAdded(info.measurement)) return;
		this.error = '';
		this.loading = [...this.loading, id];
		const name = `${productName(product)}${info.sample ? `, ${info.sample}` : ''} (${info.measurer})`;
		try {
			const channels = await this.database.curves(info.measurement);
			const curve = channels.length > 1 ? averageCurves(channels) : channels[0];
			curve.meta = { ...channels[0].meta, name, channel: channels.length > 1 ? 'average' : channels[0].meta.channel };
			const note = `${info.label}, from ${info.site}${channels.length > 1 ? ', left and right averaged' : ''}`;
			this.addItem({
				...this.common(name, CURVE_COLORS),
				catalogId: id,
				df: databaseDf(curve.meta.rig, product.category),
				kind: 'curve',
				source: { curve, note, warnings: [] },
			});
		} catch (error) {
			this.error = `${name}: ${errorText(error)}`;
		} finally {
			this.loading = this.loading.filter((loading) => loading !== id);
		}
	}

	async addBounds(upperFiles: FileList | File[], lowerFiles: FileList | File[]): Promise<void> {
		this.error = '';
		try {
			const [upper, lower] = await Promise.all([curveFromFiles(upperFiles), curveFromFiles(lowerFiles)]);
			this.addItem({ ...this.common(`${upper.curve.meta.name} bounds`, BOUNDS_COLORS), kind: 'bounds', upper, lower });
		} catch (error) {
			this.error = errorText(error);
		}
	}

	/** Adds the measurement with the EQ on it, or the EQ itself, as a curve of its own. */
	addFromEq(which: 'after' | 'eq'): void {
		const curves = this.studio.curves;
		const frequencies = this.studio.report?.frequencies ?? this.studio.preview?.frequencies;
		const measurement = this.measurement;
		if (!curves || !frequencies || !measurement) return;
		const name = which === 'after' ? `${measurement.name} with EQ` : `EQ for ${measurement.name}`;
		const curve: Curve = {
			frequencies: [...frequencies],
			values: [...(which === 'after' ? curves.after : curves.eq)],
			meta: { ...$state.snapshot(measurement.source.curve.meta), name, domain: 'compensated' },
			history: [],
		};
		const item = this.addItem({
			...this.common(name, CURVE_COLORS),
			kind: 'curve',
			source: { curve, note: MADE_BY_EQ, warnings: [] },
		});
		// The EQ is a change in level, so it stays around 0 dB where it was made.
		if (which === 'eq') item.leveled = false;
	}

	remove(id: string): void {
		this.items = this.items.filter((item) => item.id !== id);
		if (this.eq.measurementId === id) this.eq.measurementId = null;
		if (this.eq.targetId === id) this.eq.targetId = null;
		if (this.flatId === id) this.flatId = null;
		this.sync();
	}

	change(id: string, settings: ItemSettings): void {
		const item = this.find(id);
		if (!item) return;
		Object.assign(item, settings);
		this.sync();
	}

	chooseDf(id: string, df: string): void {
		const item = this.find(id);
		if (!item) return;
		item.df = df;
		if (df !== CUSTOM_COMPENSATION) item.customDf = null;
		this.sync();
	}

	async uploadDf(id: string, files: FileList | File[]): Promise<void> {
		const item = this.find(id);
		if (!item || files.length === 0) return;
		try {
			item.customDf = await curveFromFiles(files);
			this.sync();
		} catch (error) {
			this.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	setEq(change: Partial<EqChoice>): void {
		Object.assign(this.eq, change);
		this.sync();
	}

	/** Makes a curve the flat reference, or turns that off when it already is. */
	toggleFlat(id: string): void {
		this.flatId = this.flatId === id ? null : id;
	}

	/** Hands the EQ's picks to the solver. */
	private sync(): void {
		const measurement = this.measurement;
		const goal = this.target;
		const snapshot = (curve: Curve | null | undefined) => (curve ? ($state.snapshot(curve) as Curve) : null);
		const change: Partial<Inputs> = {
			measurement: snapshot(measurement?.source.curve),
			measurementDf: measurement ? snapshot(this.dfCurve(measurement)) : null,
			upper: null,
			lower: null,
			target: null,
			goalDf: goal ? snapshot(this.dfCurve(goal)) : null,
		};
		if (goal?.kind === 'bounds') {
			Object.assign(change, { goalMode: this.eq.boundsMode, upper: snapshot(goal.upper.curve), lower: snapshot(goal.lower.curve) });
		} else if (goal) {
			// Match smooths the target like the measurement, so two measured headphones compare
			// fairly. A target curve is already smooth, so it hardly changes.
			Object.assign(change, { goalMode: 'match', target: snapshot(goal.source.curve) });
		}
		this.studio.update(change);
	}

	async loadExample(example: Example): Promise<void> {
		this.error = '';
		try {
			const measurement = await fetchExampleCurve(example.measurement);
			const bounds = example.goal.mode === 'bounds_center' && {
				upper: await fetchExampleCurve([example.goal.upper]),
				lower: await fetchExampleCurve([example.goal.lower]),
			};
			const target = example.goal.mode === 'match' && (await fetchExampleCurve([example.goal.target]));
			this.items = [];
			this.openId = null;
			const df = example.compensation ?? NO_COMPENSATION;
			const measurementItem: CurveItem = { ...this.common(measurement.curve.meta.name, CURVE_COLORS), kind: 'curve', df, source: measurement };
			this.items.push(measurementItem);
			const goalItem: LibraryItem = bounds
				? { ...this.common('Bounds', BOUNDS_COLORS), kind: 'bounds', ...bounds }
				: { ...this.common(target ? target.curve.meta.name : '', CURVE_COLORS), kind: 'curve', df, source: target as LoadedCurve };
			this.items.push(goalItem);
			this.setup.chooseProfile(example.profile);
			this.flatId = null;
			this.eq = { measurementId: measurementItem.id, targetId: goalItem.id, boundsMode: 'bounds_center' };
			this.sync();
		} catch (error) {
			this.error = errorText(error);
		}
	}
}

