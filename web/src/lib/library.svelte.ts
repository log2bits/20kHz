// The curves on the graph. Any curve can be shown solid, faint or hidden, DF compensated,
// converted to read like a B&K 5128, smoothed, or made the flat reference the others are
// drawn against. Expression curves do
// math on the others. The EQ picks one as its measurement and another as its target.

import { colorsByStart } from './curveColors';
import { applySmoothing, DISPLAY_GRID, fillGaps, levelOf, PSYCHOACOUSTIC, resample, shift, subtract, type Smoothing } from './curveMath';
import { evaluate, ExpressionError, parse, references } from './expression';
import type { LoadedCurve } from './loading';
import { adjustmentCurve, hasAdjustments, NO_ADJUSTMENTS, type Adjustments } from './targetAdjust';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { DfStatus, MeasurementSpread } from './database.svelte';
import type { Curve, CurveMeta, DeviceKind, RigConversion } from './types';

export const NO_COMPENSATION = 'none';
export const CUSTOM_COMPENSATION = 'custom';
/** 1/N octave, 0 for none, or psychoacoustic like REW's. */
export const SMOOTHING_CHOICES: Smoothing[] = [0, 3, 6, 12, 24, 48, PSYCHOACOUSTIC];
/** Light enough to keep every real feature, enough to take the measurement noise off. */
const DEFAULT_SMOOTHING = 24;

/** Bounds pull the EQ toward their middle. */
const BOUNDS_GOAL = 'bounds_center';
export type Display = 'solid' | 'faint' | 'hidden';
/** Clicking a curve's swatch steps through these. */
export const DISPLAY_CYCLE: Display[] = ['solid', 'faint', 'hidden'];
export const DISPLAY_LABELS: Record<Display, string> = { solid: 'Solid', faint: 'Faint', hidden: 'Hidden' };

interface ItemCommon {
	id: string;
	/** The number in its short name, like 3 for "c3", which expressions use. Never reused. */
	tag: number;
	name: string;
	display: Display;
	/** NO_COMPENSATION, a DF's id in the list, or CUSTOM_COMPENSATION. */
	df: string;
	customDf: LoadedCurve | null;
	/** Converted to read like a B&K 5128 when its DF has a conversion, so curves from every rig
	 *  compare and EQ toward each other. */
	convert: boolean;
	/** For a curve made from others, like a product's average, how many of them were converted
	 *  to the 5128 when it was made. */
	convertedWhenMade: number;
	smoothing: Smoothing;
	/** Shifted so it averages 0 dB from 200 Hz to 2 kHz, to line up with the others. */
	leveled: boolean;
	/** Bass, tilt, treble and ear gain on top, like squig.link's target adjustments. */
	adjust: Adjustments;
	/** The search entry or database measurement it came from, if any. */
	catalogId: string | null;
	/** For a database measurement, how far to trust the DF it came with, `df`. */
	dfStatus: (DfStatus & { df: string }) | null;
	/** Where it was published, for a curve from the database. */
	link: SourceLink | null;
}
export interface SourceLink {
	/** Who published it, like the site's name. */
	label: string;
	url: string;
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
/** Math on other curves as they're drawn, like "avg(c1..c4)". */
export interface ExpressionItem extends ItemCommon {
	kind: 'expression';
	expression: string;
}
export type LibraryItem = CurveItem | BoundsItem | ExpressionItem;
/** Anything that can be a measurement or a target curve. */
export type LineItem = CurveItem | ExpressionItem;
export type ItemSettings = Partial<Pick<ItemCommon, 'name' | 'display' | 'convert' | 'smoothing' | 'leveled' | 'adjust'>> & { expression?: string };

type KindFields = Omit<CurveItem, keyof ItemCommon> | Omit<BoundsItem, keyof ItemCommon> | Omit<ExpressionItem, keyof ItemCommon>;
/** What a new item needs. The rest gets defaults. */
export type NewItem = KindFields & { name: string } & Partial<Omit<ItemCommon, 'id' | 'tag'>>;

/** An item on the display grid as drawn: DF off, smoothed and leveled. For bounds, `values`
 *  is the center. */
export interface DrawnItem {
	values: number[];
	upper?: number[];
	lower?: number[];
	/** Why an expression has no values. */
	error?: string;
}

export interface EqChoice {
	measurementId: string | null;
	/** A curve to match, or bounds to land inside. */
	targetId: string | null;
	/** Let the fit ignore misses that look like measurement error, instead of fitting the
	 *  target or bounds exactly. */
	withinError: boolean;
}

type SpreadCategory = 'iem' | 'headphones';

/** Spreads and rig conversions come per IEMs or everything that sits on the pinna. */
function categoryOf(kind: DeviceKind): SpreadCategory {
	return kind === 'iem' ? 'iem' : 'headphones';
}

/** A DF with a conversion taken back off it, so taking the result off a curve also converts it. */
function convertedDf(df: Curve, conversion: RigConversion): Curve {
	const gain = resample(conversion.curve.frequencies, conversion.curve.values, df.frequencies);
	return { ...df, values: df.values.map((value, index) => value - gain[index]) };
}

const BOUNDS_COLOR = 'var(--center)';
const MADE_BY_EQ = 'Made from the EQ in this app';
const NO_VALUES = DISPLAY_GRID.map(() => NaN);

export function isLine(item: LibraryItem | undefined): item is LineItem {
	return item?.kind === 'curve' || item?.kind === 'expression';
}

export class Library {
	items = $state<LibraryItem[]>([]);
	eq = $state<EqChoice>({ measurementId: null, targetId: null, withinError: true });
	/** How measurements of one headphone disagree, per category, from the database. */
	spreads = $state.raw<Partial<Record<SpreadCategory, MeasurementSpread>>>({});
	/** The curve drawn as 0 dB, with every other curve shown relative to it. */
	flatId = $state<string | null>(null);
	/** The item whose settings are open, if any. */
	openId = $state<string | null>(null);
	/** The item picked on the graph, marked in the list. */
	selectedId = $state<string | null>(null);
	/** Converts every curve that can be to the 5128. Each curve can also opt out on its own. */
	convertToReference = $state(true);
	error = $state('');
	/** Every item as drawn, by id. Expressions read the items they name from here. */
	readonly drawn = $derived.by(() => this.drawAll());
	/** Each curve's color, in rainbow order of where it starts at the left edge. */
	readonly colors = $derived.by(() => {
		const lines = this.items.filter((item) => item.kind !== 'bounds').map((item) => ({ id: item.id, values: this.drawn.get(item.id)?.values ?? NO_VALUES }));
		return colorsByStart(lines);
	});
	/** The target plus or minus the measurement spread, as drawn, when it's fit within error. */
	readonly goalBand = $derived.by((): { upper: number[]; lower: number[] } | null => {
		const goal = this.target;
		if (!isLine(goal)) return null;
		const spread = this.spreadAt(DISPLAY_GRID, this.curveOf(goal).meta.kind);
		const center = this.drawn.get(goal.id)?.values;
		if (!spread || !center) return null;
		return { upper: center.map((value, index) => value + spread[index]), lower: center.map((value, index) => value - spread[index]) };
	});
	private nextTag = 1;

	constructor(
		private studio: Studio,
		private setup: Setup,
	) {}

	find(id: string | null): LibraryItem | undefined {
		return this.items.find((item) => item.id === id);
	}

	colorOf(item: LibraryItem): string {
		return item.kind === 'bounds' ? BOUNDS_COLOR : (this.colors.get(item.id) ?? BOUNDS_COLOR);
	}

	get measurement(): LineItem | undefined {
		const item = this.find(this.eq.measurementId);
		return isLine(item) ? item : undefined;
	}

	get target(): LibraryItem | undefined {
		return this.find(this.eq.targetId);
	}

	/** The DF curve an item is taken off by, with its conversion to the 5128 folded in, or null
	 *  when it's already compensated. */
	dfCurve(item: LibraryItem): Curve | null {
		if (item.kind === 'expression') return null;
		if (item.df === CUSTOM_COMPENSATION) return item.customDf?.curve ?? null;
		return this.compensationCurve(item.df, this.kindOf(item), this.convertToReference && item.convert);
	}

	/** A DF from the list by id, converting to the 5128 when asked and it has a conversion. */
	compensationCurve(df: string, kind: DeviceKind, convert: boolean): Curve | null {
		const curve = this.setup.compensations.find((compensation) => compensation.id === df)?.curve ?? null;
		const conversion = convert ? this.conversionAfter(df, kind) : null;
		return curve && conversion ? convertedDf(curve, conversion) : curve;
	}

	/** The conversion to the 5128 that goes with a DF, for this kind of headphone. */
	conversionAfter(df: string, kind: DeviceKind): RigConversion | null {
		return this.setup.conversions.find((conversion) => conversion.from === df && conversion.category === categoryOf(kind)) ?? null;
	}

	/** The item's conversion to the 5128, whether or not it's switched on. */
	conversionOf(item: LibraryItem): RigConversion | null {
		return item.kind === 'expression' ? null : this.conversionAfter(item.df, this.kindOf(item));
	}

	/** Whether the item is drawn converted to the 5128 right now. */
	isConverted(item: LibraryItem): boolean {
		return this.convertToReference && item.convert && this.conversionOf(item) !== null;
	}

	setConvertToReference(on: boolean): void {
		this.convertToReference = on;
		this.sync();
	}

	private kindOf(item: CurveItem | BoundsItem): DeviceKind {
		return (item.kind === 'curve' ? item.source : item.upper).curve.meta.kind;
	}

	/** A line as one curve for the solver. An expression is its drawn values, compensated. */
	curveOf(item: LineItem): Curve {
		if (item.kind === 'curve') {
			const curve = item.source.curve;
			if (!hasAdjustments(item.adjust)) return curve;
			const added = adjustmentCurve(item.adjust, curve.frequencies);
			return { ...curve, values: curve.values.map((value, index) => value + added[index]) };
		}
		const meta: CurveMeta = { name: item.name, rig: 'other', domain: 'compensated', kind: 'over_ear', channel: 'average', coupling: '', source: item.expression, measurer: '', date: '' };
		return { frequencies: [...DISPLAY_GRID], values: fillGaps(this.drawn.get(item.id)?.values ?? NO_VALUES), meta, history: [] };
	}

	private drawAll(): Map<string, DrawnItem> {
		const drawn = new Map<string, DrawnItem>();
		const inProgress = new Set<string>();
		const byTag = new Map(this.items.map((item) => [item.tag, item]));
		const tags = this.items.map((item) => item.tag);
		const draw = (item: LibraryItem): DrawnItem => {
			const done = drawn.get(item.id);
			if (done) return done;
			if (inProgress.has(item.id)) return { values: NO_VALUES, error: `c${item.tag} uses itself` };
			inProgress.add(item.id);
			const result = item.kind === 'expression' ? this.drawExpression(item, byTag, tags, draw) : this.drawSource(item);
			inProgress.delete(item.id);
			drawn.set(item.id, result);
			return result;
		};
		this.items.forEach(draw);
		return drawn;
	}

	/** A file or database curve, or bounds: DF off, smoothed, leveled. */
	private drawSource(item: CurveItem | BoundsItem): DrawnItem {
		const df = this.dfCurve(item);
		const dfValues = df ? resample(df.frequencies, df.values) : null;
		const added = hasAdjustments(item.adjust) ? adjustmentCurve(item.adjust, DISPLAY_GRID) : null;
		const prepare = (curve: Curve) => {
			let values = resample(curve.frequencies, curve.values);
			if (dfValues) values = subtract(values, dfValues);
			if (added) values = values.map((value, index) => value + added[index]);
			return applySmoothing(values, item.smoothing);
		};
		if (item.kind === 'curve') {
			const values = prepare(item.source.curve);
			return { values: item.leveled ? shift(values, -levelOf(values)) : values };
		}
		const upper = prepare(item.upper.curve);
		const lower = prepare(item.lower.curve);
		const center = upper.map((value, index) => (value + lower[index]) / 2);
		const offset = item.leveled ? -levelOf(center) : 0;
		return { values: shift(center, offset), upper: shift(upper, offset), lower: shift(lower, offset) };
	}

	private drawExpression(
		item: ExpressionItem,
		byTag: Map<number, LibraryItem>,
		tags: number[],
		draw: (item: LibraryItem) => DrawnItem,
	): DrawnItem {
		try {
			const expression = parse(item.expression);
			const operands = new Map<number, number[]>();
			for (const tag of references(expression, tags)) {
				const operand = byTag.get(tag);
				if (!operand) continue;
				const drawnOperand = draw(operand);
				if (drawnOperand.error) throw new ExpressionError(`c${tag}: ${drawnOperand.error}`);
				operands.set(tag, drawnOperand.values);
			}
			let values = evaluate(expression, operands, DISPLAY_GRID.length);
			if (hasAdjustments(item.adjust)) {
				const added = adjustmentCurve(item.adjust, DISPLAY_GRID);
				values = values.map((value, index) => value + added[index]);
			}
			if (item.smoothing !== 0) values = applySmoothing(fillGaps(values), item.smoothing);
			return { values: item.leveled ? shift(values, -levelOf(values)) : values };
		} catch (error) {
			if (!(error instanceof ExpressionError)) throw error;
			return { values: NO_VALUES, error: error.message };
		}
	}

	/** Adds an item with defaults for what it leaves out, and returns it. */
	add(fields: NewItem): LibraryItem {
		const tag = this.nextTag++;
		const item = {
			display: 'solid',
			df: NO_COMPENSATION,
			customDf: null,
			convert: true,
			convertedWhenMade: 0,
			smoothing: fields.kind === 'expression' ? 0 : DEFAULT_SMOOTHING,
			leveled: true,
			adjust: { ...NO_ADJUSTMENTS },
			catalogId: null,
			dfStatus: null,
			link: null,
			...fields,
			id: `curve-${tag}`,
			tag,
		} as LibraryItem;
		this.items.push(item);
		this.sync();
		return this.items[this.items.length - 1];
	}

	/** Replaces every item, for loading an example. */
	replaceAll(items: NewItem[], eq: Partial<EqChoice>): LibraryItem[] {
		this.items = [];
		this.openId = null;
		this.flatId = null;
		this.selectedId = null;
		const added = items.map((fields) => this.add(fields));
		this.eq = { measurementId: null, targetId: null, withinError: this.eq.withinError, ...eq };
		this.sync();
		return added;
	}

	isAdded(catalogId: string): boolean {
		return this.items.some((item) => item.catalogId === catalogId);
	}

	/** A new expression averaging every curve in the list, to edit from there. */
	addExpression(expression: string, name = 'Expression'): LibraryItem {
		const item = this.add({ kind: 'expression', name, expression });
		this.openId = item.id;
		return item;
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
			meta: { ...$state.snapshot(this.curveOf(measurement).meta), name, domain: 'compensated' },
			history: [],
		};
		// The EQ is a change in level, so it stays around 0 dB where it was made.
		this.add({ kind: 'curve', name, source: { curve, note: MADE_BY_EQ, warnings: [] }, leveled: which !== 'eq' });
	}

	remove(id: string): void {
		this.items = this.items.filter((item) => item.id !== id);
		if (this.eq.measurementId === id) this.eq.measurementId = null;
		if (this.eq.targetId === id) this.eq.targetId = null;
		if (this.flatId === id) this.flatId = null;
		if (this.selectedId === id) this.selectedId = null;
		this.sync();
	}

	change(id: string, settings: ItemSettings): void {
		const item = this.find(id);
		if (!item) return;
		Object.assign(item, settings);
		this.sync();
	}

	/** Solid, then faint, then hidden, then solid again. */
	cycleDisplay(id: string): void {
		const item = this.find(id);
		if (!item) return;
		this.change(id, { display: DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(item.display) + 1) % DISPLAY_CYCLE.length] });
	}

	chooseDf(id: string, df: string): void {
		const item = this.find(id);
		if (!item) return;
		item.df = df;
		if (df !== CUSTOM_COMPENSATION) item.customDf = null;
		this.sync();
	}

	setCustomDf(id: string, customDf: LoadedCurve): void {
		const item = this.find(id);
		if (!item) return;
		item.df = CUSTOM_COMPENSATION;
		item.customDf = customDf;
		this.sync();
	}

	setEq(change: Partial<EqChoice>): void {
		Object.assign(this.eq, change);
		this.sync();
	}

	/** Makes a curve the flat reference, or turns that off when it already is. */
	toggleFlat(id: string): void {
		this.flatId = this.flatId === id ? null : id;
	}

	/** The measurement spread to fit within, or null when it's fit exactly. It's the
	 *  measurement's kind of headphone that counts, then the goal's. */
	private spreadFor(goalKind: DeviceKind): MeasurementSpread | null {
		if (!this.eq.withinError) return null;
		const measurement = this.measurement;
		const kind = measurement ? this.curveOf(measurement).meta.kind : goalKind;
		return this.spreads[categoryOf(kind)] ?? null;
	}

	/** The whole spread either side of a target, at `frequencies`, or null when it's fit exactly. */
	private spreadAt(frequencies: number[], targetKind: DeviceKind): number[] | null {
		const total = this.spreadFor(targetKind)?.total;
		return total ? resample(total.frequencies, total.values, frequencies) : null;
	}

	/** Hands the EQ's picks to the solver. */
	sync(): void {
		const measurement = this.measurement;
		const goal = this.target;
		const snapshot = (curve: Curve | null | undefined) => (curve ? ($state.snapshot(curve) as Curve) : null);
		const change: Partial<Inputs> = {
			measurement: measurement ? snapshot(this.curveOf(measurement)) : null,
			measurementDf: measurement ? snapshot(this.dfCurve(measurement)) : null,
			upper: null,
			lower: null,
			target: null,
			goalDf: goal ? snapshot(this.dfCurve(goal)) : null,
			measurementError: null,
		};
		if (goal?.kind === 'bounds') {
			const upper = snapshot(goal.upper.curve)!;
			const lower = snapshot(goal.lower.curve)!;
			Object.assign(change, { goalMode: BOUNDS_GOAL, upper, lower, measurementError: this.spreadFor(upper.meta.kind)?.error ?? null });
		} else if (goal) {
			const target = snapshot(this.curveOf(goal))!;
			// Match smooths the target like the measurement, so two measured headphones compare
			// fairly. A target curve is already smooth, so it hardly changes.
			Object.assign(change, { goalMode: 'match', target, measurementError: this.spreadFor(target.meta.kind)?.error ?? null });
		}
		this.studio.update(change);
	}
}
