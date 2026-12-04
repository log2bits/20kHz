// The curves on the graph and what each one is for. Any curve can be shown, hidden, DF
// compensated and smoothed. The EQ picks one as the measurement and another as the goal.

import { resample, smooth, subtract } from './curveMath';
import type { CatalogEntry } from './catalog';
import { curveFromFiles, fetchCurve, fetchExampleCurve, type Example, type LoadedCurve } from './loading';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { Curve } from './types';

export const NO_COMPENSATION = 'none';
export const CUSTOM_COMPENSATION = 'custom';
/** 1/N octave. 0 is no smoothing. */
export const SMOOTHING_CHOICES = [0, 3, 6, 12, 24];

/** A response is drawn solid. A target is drawn dashed, as something to aim at. */
export type CurveRole = 'response' | 'target';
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
	role: CurveRole;
	source: LoadedCurve;
}
/** An upper and lower bound, drawn as one shaded band with a dashed center. */
export interface BoundsItem extends ItemCommon {
	kind: 'bounds';
	upper: LoadedCurve;
	lower: LoadedCurve;
}
export type LibraryItem = CurveItem | BoundsItem;
export type ItemSettings = Partial<Pick<ItemCommon, 'name' | 'visible' | 'smoothing' | 'leveled'> & { role: CurveRole }>;

/** An item on the display grid, after its DF and smoothing. For bounds, `values` is the center. */
export interface ProcessedItem {
	values: number[];
	upper?: number[];
	lower?: number[];
}

export interface EqChoice {
	enabled: boolean;
	measurementId: string | null;
	goalId: string | null;
	boundsMode: BoundsMode;
}

const RESPONSE_COLORS = ['var(--curve-1)', 'var(--curve-2)', 'var(--curve-3)', 'var(--curve-4)', 'var(--curve-5)', 'var(--curve-6)'];
const TARGET_COLORS = ['var(--center)', 'var(--curve-7)', 'var(--curve-8)', ...RESPONSE_COLORS];
const MADE_BY_EQ = 'Made from the EQ in this app';

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class Library {
	items = $state<LibraryItem[]>([]);
	eq = $state<EqChoice>({ enabled: false, measurementId: null, goalId: null, boundsMode: 'bounds_center' });
	/** The item whose settings are open, if any. */
	openId = $state<string | null>(null);
	error = $state('');
	/** Everything the search can find. */
	catalog = $state.raw<CatalogEntry[]>([]);
	/** Search entries being fetched. */
	loading = $state<string[]>([]);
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

	get goal(): LibraryItem | undefined {
		return this.find(this.eq.goalId);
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
			smoothing: 0,
			leveled: true,
			catalogId: null,
		};
	}

	private addItem(item: LibraryItem): LibraryItem {
		this.items.push(item);
		this.fillEqPicks();
		this.sync();
		return this.items[this.items.length - 1];
	}

	/** Pick one file, or two for left and right, which get averaged into one curve. */
	async addFiles(files: FileList | File[], role: CurveRole = 'response'): Promise<void> {
		if (files.length === 0) return;
		this.error = '';
		try {
			const source = await curveFromFiles(files);
			const item = this.addItem({ ...this.common(source.curve.meta.name, role === 'target' ? TARGET_COLORS : RESPONSE_COLORS), kind: 'curve', role, source });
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
			if (entry.kind === 'bounds') {
				const [upper, lower] = await Promise.all([fetchCurve([entry.upper!]), fetchCurve([entry.lower!])]);
				this.addItem({ ...this.common(entry.name, TARGET_COLORS), ...fromEntry, kind: 'bounds', upper: credited(upper), lower: credited(lower) });
			} else if (entry.kind === 'compensation') {
				const builtin = this.setup.compensations.find((compensation) => compensation.id === entry.builtinId);
				if (!builtin) throw new Error(`${entry.name} isn't built in`);
				const source = { curve: structuredClone($state.snapshot(builtin.curve)) as Curve, note: builtin.note ?? 'Built in', warnings: [] };
				this.addItem({ ...this.common(entry.name, RESPONSE_COLORS), catalogId: entry.id, kind: 'curve', role: 'response', source: credited(source) });
			} else {
				const role: CurveRole = entry.kind === 'target' ? 'target' : 'response';
				const source = credited(await fetchCurve(entry.files ?? []));
				this.addItem({ ...this.common(entry.name, role === 'target' ? TARGET_COLORS : RESPONSE_COLORS), ...fromEntry, kind: 'curve', role, source });
			}
		} catch (error) {
			this.error = `${entry.name}: ${errorText(error)}`;
		} finally {
			this.loading = this.loading.filter((id) => id !== entry.id);
		}
	}

	async addBounds(upperFiles: FileList | File[], lowerFiles: FileList | File[]): Promise<void> {
		this.error = '';
		try {
			const [upper, lower] = await Promise.all([curveFromFiles(upperFiles), curveFromFiles(lowerFiles)]);
			this.addItem({ ...this.common(`${upper.curve.meta.name} bounds`, TARGET_COLORS), kind: 'bounds', upper, lower });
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
			...this.common(name, RESPONSE_COLORS),
			kind: 'curve',
			role: 'response',
			source: { curve, note: MADE_BY_EQ, warnings: [] },
		});
		// The EQ is a change in level, so it stays around 0 dB where it was made.
		if (which === 'eq') item.leveled = false;
	}

	remove(id: string): void {
		this.items = this.items.filter((item) => item.id !== id);
		if (this.eq.measurementId === id) this.eq.measurementId = null;
		if (this.eq.goalId === id) this.eq.goalId = null;
		this.fillEqPicks();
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
		this.fillEqPicks();
		this.sync();
	}

	/** With the EQ on, fills an empty measurement or goal pick with the likeliest curve. */
	private fillEqPicks(): void {
		if (!this.eq.enabled) return;
		const curves = this.items.filter((item): item is CurveItem => item.kind === 'curve');
		this.eq.measurementId ??= curves.find((item) => item.role === 'response')?.id ?? null;
		const others = this.items.filter((item) => item.id !== this.eq.measurementId);
		this.eq.goalId ??= (others.find((item) => item.kind === 'bounds' || item.role === 'target') ?? others[0])?.id ?? null;
	}

	/** Hands the EQ's picks to the solver. With the EQ off it has nothing to solve. */
	private sync(): void {
		const measurement = this.eq.enabled ? this.measurement : undefined;
		const goal = this.eq.enabled ? this.goal : undefined;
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
			Object.assign(change, { goalMode: goal.role === 'target' ? 'target' : 'match', target: snapshot(goal.source.curve) });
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
			const measurementItem: CurveItem = { ...this.common(measurement.curve.meta.name, RESPONSE_COLORS), kind: 'curve', role: 'response', df, source: measurement };
			this.items.push(measurementItem);
			const goalItem: LibraryItem = bounds
				? { ...this.common('Bounds', TARGET_COLORS), kind: 'bounds', ...bounds }
				: { ...this.common(target ? target.curve.meta.name : '', RESPONSE_COLORS), kind: 'curve', role: 'response', df, source: target as LoadedCurve };
			this.items.push(goalItem);
			this.setup.chooseProfile(example.profile);
			this.eq = { enabled: true, measurementId: measurementItem.id, goalId: goalItem.id, boundsMode: 'bounds_center' };
			this.sync();
		} catch (error) {
			this.error = errorText(error);
		}
	}
}

