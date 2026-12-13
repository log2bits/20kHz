// The curves on the graph. Any curve can be shown or hidden, DF compensated,
// converted to read like a B&K 5128, smoothed, or made the flat reference the others are
// drawn against. Expression curves do
// math on the others. The EQ picks one as its measurement and another as its target.

import { isEarId } from './ears';
import { colorsByStart } from './curveColors';
import { applySmoothing, blankedOutside, DISPLAY_GRID, fillGaps, levelOf, onDisplayGrid, PSYCHOACOUSTIC, resample, shift, subtract, type Smoothing } from './curveMath';
import { asHeard } from './asHeard';
import { earShiftSmoothing } from './earShiftSmoothing.svelte';
import { evaluate, ExpressionError, parse, references } from './expression';
import { frozen } from './freeze';
import type { LoadedCurve } from './loading';
import { adjustmentCurve, hasAdjustments, NO_ADJUSTMENTS, type Adjustments } from './targetAdjust';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { DfStatus } from './database.svelte';
import { deviceMode } from './deviceMode.svelte';
import { graphScale } from './graphScale.svelte';
import { isHeadphoneKind, type Curve, type CurveMeta, type DeviceKind, type HeadphoneKind, type RigConversion } from './types';

export const NO_COMPENSATION = 'none';
const CUSTOM_COMPENSATION = 'custom';
/** An expression mixing kinds evenly takes the first of them here. */
const KIND_TIE_ORDER: DeviceKind[] = ['over_ear', 'iem', 'speaker'];
/** 1/N octave, 0 for none, or psychoacoustic like REW's. */
export const SMOOTHING_CHOICES: Smoothing[] = [0, 3, 6, 12, 24, 48, PSYCHOACOUSTIC];
/** Light enough to keep every real feature, enough to take the measurement noise off. */
export const DEFAULT_SMOOTHING = 24;

/** Bounds pull the EQ toward their middle. */
export type Display = 'solid' | 'hidden';
/** Clicking a curve's swatch steps through these. */
const DISPLAY_CYCLE: Display[] = ['solid', 'hidden'];

/** The display a click on a curve's swatch moves to. */
export function nextDisplay(display: Display): Display {
	return DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(display) + 1) % DISPLAY_CYCLE.length];
}
export const DISPLAY_LABELS: Record<Display, string> = { solid: 'Visible', hidden: 'Hidden' };

interface ItemCommon {
	id: string;
	/** The number in its short name, like 3 for "c3", which expressions use. Never reused. */
	tag: number;
	name: string;
	display: Display;
	/** Drawn dashed, or for bounds, filled with diagonal lines. */
	dashed: boolean;
	/** NO_COMPENSATION, a DF's id in the list, or CUSTOM_COMPENSATION. */
	df: string;
	customDf: LoadedCurve | null;
	/** Converted to read like a B&K 5128 when its DF has a conversion, so curves from every rig
	 *  compare and EQ toward each other. */
	convert: boolean;
	/** A measurement of a headphone, so it carries measurement error even as a target. */
	measured: boolean;
	/** Added as a target, from a target's entry or a target file, so it's drawn under the
	 *  other curves. */
	target: boolean;
	/** For a product's or brand's average, what it was made from. */
	average: AverageOf | null;
	smoothing: Smoothing;
	/** Shifted so it sounds as loud as a flat curve, to line up with the others. */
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
/** What a product's or brand's average was made from. */
export interface AverageOf {
	measurements: number;
	/** For a brand's average, how many products. Each product's measurements are averaged
	 *  first, so one measured often doesn't outweigh the rest. */
	products: number | null;
	/** How many of the measurements were converted to the 5128 after each DF. */
	converted: { df: string; count: number }[];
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
export type ItemSettings = Partial<Pick<ItemCommon, 'name' | 'display' | 'dashed' | 'convert' | 'smoothing' | 'leveled' | 'adjust'>> & { expression?: string };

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
}

type ConversionCategory = 'iem' | 'headphones';

/** Rig conversions come per IEMs or everything that sits on the pinna. */
function categoryOf(kind: DeviceKind): ConversionCategory {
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

/** A curve with bass, tilt, treble and ear gain added. */
function withAdjustments(curve: Curve, adjust: Adjustments): Curve {
	if (!hasAdjustments(adjust)) return curve;
	const added = adjustmentCurve(adjust, curve.frequencies);
	return { ...curve, values: curve.values.map((value, index) => value + added[index]) };
}

export class Library {
	items = $state<LibraryItem[]>([]);
	eq = $state<EqChoice>({ measurementId: null, targetId: null });
	/** Whether Auto EQ fits the measurement and the target as most listeners hear them. */
	approximate = $state(true);
	/** What products measure like and how much one measurement says, per category, on the
	 *  display grid. */
	/** The curve drawn as 0 dB, with every other curve shown relative to it. */
	flatId = $state<string | null>(null);
	/** The item whose settings are open, if any. */
	openId = $state<string | null>(null);
	/** A curve whose settings the legend should open, like one just added that needs its DF
	 *  picked, or a row clicked in the curve table. */
	settingsRequest = $state<string | null>(null);
	/** The item picked on the graph, marked in the list. */
	selectedId = $state<string | null>(null);
	/** Converts every curve that can be to the 5128. Each curve can also opt out on its own. */
	convertToReference = $state(true);
	error = $state('');
	/** Every item as drawn, by id. Expressions read the items they name from here. */
	readonly drawn = $derived.by(() => this.drawAll(this.raw));
	/** Every item with its DF left on, for the Library graph's "As measured". Worked out only
	 *  when that graph reads it. */
	readonly drawnAsMeasured = $derived.by(() => this.drawAll(true));
	/** Each curve's color, in rainbow order of where it starts at the left edge. */
	readonly colors = $derived.by(() => {
		const lines = this.items.filter((item) => item.kind !== 'bounds').map((item) => ({ id: item.id, values: this.drawn.get(item.id)?.values ?? NO_VALUES }));
		return colorsByStart(lines);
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

	/** Bounds are only for comparing, so the target is always a line. */
	get target(): LineItem | undefined {
		const item = this.find(this.eq.targetId);
		return isLine(item) ? item : undefined;
	}

	/** The DF curve an item is taken off by, with its conversion to the 5128 folded in, or null
	 *  when it's already compensated. */
	dfCurve(item: LibraryItem): Curve | null {
		const kind = this.kindOf(item);
		if (!kind || this.raw) return null;
		if (item.df === CUSTOM_COMPENSATION) return item.customDf?.curve ?? null;
		return this.compensationCurve(item.df, kind, this.convertToReference && item.convert);
	}

	/** The item's DF on the display grid. */
	private dfOnGrid(item: LibraryItem, raw = this.raw): number[] | null {
		const kind = this.kindOf(item);
		if (!kind || raw) return null;
		if (item.df === CUSTOM_COMPENSATION) return item.customDf ? onDisplayGrid(item.customDf.curve) : null;
		return this.compensationOnGrid(item.df, kind, this.convertToReference && item.convert);
	}

	/** compensationCurve on the display grid. Kept until the DF list or the conversions change,
	 *  since a converted DF is a new curve each time and averages take hundreds of these. */
	compensationOnGrid(df: string, kind: DeviceKind, convert: boolean): number[] | null {
		const { compensations, conversions } = this.setup;
		if (this.dfCache.compensations !== compensations || this.dfCache.conversions !== conversions) this.dfCache = { compensations, conversions, values: new Map() };
		const key = `${df} ${kind} ${convert}`;
		if (!this.dfCache.values.has(key)) {
			const curve = this.compensationCurve(df, kind, convert);
			this.dfCache.values.set(key, curve ? resample(curve.frequencies, curve.values) : null);
		}
		return this.dfCache.values.get(key)!;
	}
	private dfCache: { compensations: unknown; conversions: unknown; values: Map<string, number[] | null> } = { compensations: null, conversions: null, values: new Map() };

	/** A DF from the list by id, converting to the 5128 when asked and it has a conversion. */
	compensationCurve(df: string, kind: DeviceKind, convert: boolean): Curve | null {
		const curve = this.setup.compensations.find((compensation) => compensation.id === df)?.curve ?? null;
		const conversion = convert ? this.conversionAfter(df, kind) : null;
		return curve && conversion ? convertedDf(curve, conversion) : curve;
	}

	/** A compensated curve with a DF put back on, so it reads like that DF's rig and As
	 *  measured can show it that way. The library takes the DF off again everywhere else. */
	withDfOn(curve: Curve, df: string, convert: boolean): Curve {
		const field = this.compensationCurve(df, curve.meta.kind, convert);
		if (!field) return curve;
		const added = resample(field.frequencies, field.values, curve.frequencies);
		return { ...curve, values: curve.values.map((value, index) => value + added[index]), meta: { ...curve.meta, domain: 'raw' } };
	}

	/** The conversion to the 5128 that goes with a DF, for this kind of headphone. */
	conversionAfter(df: string, kind: DeviceKind): RigConversion | null {
		return this.setup.conversions.find((conversion) => conversion.from === df && conversion.category === categoryOf(kind)) ?? null;
	}

	/** The item's conversion to the 5128, whether or not it's switched on. */
	conversionOf(item: LibraryItem): RigConversion | null {
		const kind = this.kindOf(item);
		return kind ? this.conversionAfter(item.df, kind) : null;
	}

	/** Whether the item is drawn converted to the 5128 right now. */
	isConverted(item: LibraryItem): boolean {
		return !this.raw && this.convertToReference && item.convert && this.conversionOf(item) !== null;
	}

	/** The DF everything of a kind converts to, by id in the DF list. */
	referenceDfOf(kind: DeviceKind): string | null {
		return this.setup.conversions.find((conversion) => conversion.category === categoryOf(kind))?.to ?? null;
	}

	/** What the EQ fits for the item, on the display grid with its DF off, its adjustments and
	 *  smoothing on. For the measurement and the goal, that's what most listeners likely hear
	 *  from it: averaged over how ears move its peaks and dips, unless the user said not to.
	 *  Sent compensated, so the solver doesn't take a DF off a second time on its own grid,
	 *  where a sharp DF wouldn't line up. */
	fittedValuesOf(item: LineItem): number[] {
		return this.compensatedOf(item, true);
	}

	/** The measurement with an EQ on, both on the display grid. It starts from the measurement
	 *  in full detail with its DF off, not the solver's copy, which is smoothed for fitting and
	 *  can be averaged over ears. */
	withEq(measurement: LineItem, eq: number[]): number[] {
		return this.compensatedOf(measurement, false).map((value, point) => value + eq[point]);
	}

	/** The item on the display grid with its DF off, its adjustments and smoothing on, and when
	 *  `adjusted`, what the data knows about it. */
	private compensatedOf(item: LineItem, adjusted: boolean, raw = this.raw): number[] {
		const earKind = adjusted && this.averagesEars(item) ? this.earKind() : null;
		const adjust = (values: number[]) => (earKind ? asHeard(values, earKind) : values);
		if (item.kind !== 'curve') return adjust(fillGaps(this.drawn.get(item.id)?.values ?? NO_VALUES));
		const df = this.dfOnGrid(item, raw);
		let values = adjust(df ? subtract(onDisplayGrid(item.source.curve), df) : onDisplayGrid(item.source.curve));
		if (hasAdjustments(item.adjust)) {
			const added = adjustmentCurve(item.adjust, DISPLAY_GRID);
			values = values.map((value, point) => value + added[point]);
		}
		return applySmoothing(values, item.smoothing);
	}

	/** The item on the display grid with its DF off, adjustments and smoothing on, in any mode.
	 *  Null for an expression in Speakers, whose drawn curve has no DF off to begin with. */
	compensatedValuesOf(item: LineItem): number[] | null {
		if (item.kind === 'expression' && this.raw) return null;
		return this.compensatedOf(item, false, false);
	}

	/** The name of the DF that comes off the item, or null when none does. */
	dfNameOf(item: LibraryItem): string | null {
		if (item.kind === 'expression' || item.df === NO_COMPENSATION) return null;
		if (item.df === CUSTOM_COMPENSATION) return item.customDf?.curve.meta.name ?? 'Your own DF';
		return this.setup.compensations.find((compensation) => compensation.id === item.df)?.name ?? item.df;
	}

	/** Whether the EQ fits the item as listeners hear it rather than as the rig measured it.
	 *  Approximate does that for the measurement and the target together, since both reach the
	 *  same listener's ears. */
	averagesEars(item: LineItem): boolean {
		if (!this.approximate || this.earKind() === null) return false;
		return item.id === this.eq.measurementId || item.id === this.eq.targetId;
	}

	/** Whose ears the EQ averages over: the kind of the headphone being EQ'd, since its goal is
	 *  heard through the same ears, or the mode's until one is picked. Over-ears go by the outer
	 *  ear and in-ears by the canal past the tip. Speakers have no ears, so they have none. */
	earKind(): HeadphoneKind | null {
		const modeKind = deviceMode.headphoneKind;
		if (modeKind === null) return null;
		const measured = this.measurement ? this.likelyKindOf(this.measurement) : modeKind;
		return isHeadphoneKind(measured) ? measured : null;
	}

	setConvertToReference(on: boolean): void {
		this.convertToReference = on;
		this.sync();
	}

	/** Whether a measurement waits for its DF to be picked. With none known it can't line up
	 *  with other curves, so outside Speakers it stays off the graph and out of the EQ until then. */
	needsDf(item: LibraryItem): boolean {
		return item.kind === 'curve' && item.measured && item.df === NO_COMPENSATION && item.dfStatus?.kind === 'unknown' && !this.raw;
	}

	/** Speakers draw every curve as it came, with no DF taken off. */
	private get raw(): boolean {
		return deviceMode.drawsRaw;
	}

	/** Whether the mode shown takes this item. An expression mixes others, so it goes anywhere. */
	inMode(item: LibraryItem): boolean {
		const kind = this.kindOf(item);
		return kind === null || kind === deviceMode.deviceKind;
	}

	/** Whether the graph shows this item now. The vs choice picks the kinds of curve shown, and
	 *  only the kind in use gets its bounds, since bounds are drawn against that kind's middle. */
	inView(item: LibraryItem): boolean {
		const kind = this.kindOf(item);
		// Preference bounds are what listeners like with the DF off, so vs raw, where every DF
		// stays on, they'd be in the wrong place and are left out.
		if (item.kind === 'bounds') return kind === deviceMode.deviceKind && graphScale.shows(kind) && !(graphScale.measured && item.catalogId !== null && !isEarId(item.catalogId));
		return graphScale.shows(kind);
	}

	/** How the item is drawn right now: as set, or hidden when the vs choice leaves it out. */
	shownAs(item: LibraryItem): Display {
		return this.inView(item) ? item.display : 'hidden';
	}

	/** What kind of headphone an item is for. An expression mixes others, so it has none. */
	kindOf(item: LibraryItem): DeviceKind | null {
		if (item.kind === 'expression') return null;
		return (item.kind === 'curve' ? item.source : item.upper).curve.meta.kind;
	}

	/** A line as one curve for the solver, adjustments on. An expression is its drawn values,
	 *  compensated. */
	curveOf(item: LineItem): Curve {
		if (item.kind === 'curve') return withAdjustments(item.source.curve, item.adjust);
		const meta: CurveMeta = { name: item.name, rig: 'other', domain: 'compensated', kind: 'over_ear', channel: 'average', coupling: '', source: item.expression, measurer: '', date: '' };
		return { frequencies: [...DISPLAY_GRID], values: fillGaps(this.drawn.get(item.id)?.values ?? NO_VALUES), meta, history: [] };
	}

	/** The items as the Library graph draws them now. */
	get drawnOnGraph(): Map<string, DrawnItem> {
		return graphScale.measured ? this.drawnAsMeasured : this.drawn;
	}

	private drawAll(raw: boolean): Map<string, DrawnItem> {
		const drawn = new Map<string, DrawnItem>();
		const inProgress = new Set<string>();
		const byTag = new Map(this.items.map((item) => [item.tag, item]));
		const tags = this.items.map((item) => item.tag);
		const draw = (item: LibraryItem): DrawnItem => {
			const done = drawn.get(item.id);
			if (done) return done;
			if (inProgress.has(item.id)) return { values: NO_VALUES, error: `c${item.tag} uses itself` };
			inProgress.add(item.id);
			const result = item.kind === 'expression' ? this.drawExpression(item, byTag, tags, draw) : this.drawSource(item, raw);
			inProgress.delete(item.id);
			drawn.set(item.id, result);
			return result;
		};
		this.items.forEach(draw);
		return drawn;
	}

	/** A file or database curve, or bounds: DF off, smoothed, leveled. */
	private drawSource(item: CurveItem | BoundsItem, raw = this.raw): DrawnItem {
		if (this.needsDf(item)) return { values: NO_VALUES };
		const dfValues = this.dfOnGrid(item, raw);
		const added = hasAdjustments(item.adjust) ? adjustmentCurve(item.adjust, DISPLAY_GRID) : null;
		const prepareValues = (onGrid: number[]) => {
			let values = onGrid;
			if (dfValues) values = subtract(values, dfValues);
			if (added) values = values.map((value, index) => value + added[index]);
			return applySmoothing(values, item.smoothing);
		};
		const prepare = (curve: Curve) => prepareValues(onDisplayGrid(curve));
		if (item.kind === 'curve') {
			const values = prepare(item.source.curve);
			const leveled = item.leveled ? shift(values, -levelOf(values)) : values;
			return { values: isEarId(item.catalogId) ? blankedOutside(leveled, item.source.curve.frequencies) : leveled };
		}
		const upper = prepare(item.upper.curve);
		const lower = prepare(item.lower.curve);
		const center = upper.map((value, index) => (value + lower[index]) / 2);
		const offset = item.leveled ? -levelOf(center) : 0;
		// An ear band only covers its own data's frequencies.
		const drawn = (values: number[]) => (isEarId(item.catalogId) ? blankedOutside(shift(values, offset), item.upper.curve.frequencies) : shift(values, offset));
		return { values: drawn(center), upper: drawn(upper), lower: drawn(lower) };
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
		const item = this.itemFrom(fields, this.nextTag++);
		this.items.push(item);
		if (this.needsDf(item)) this.settingsRequest = item.id;
		this.sync();
		return this.items[this.items.length - 1];
	}

	/** A file or database curve, or bounds, as the graph would draw it once added. Null for an
	 *  expression, or one that still needs a DF. */
	previewOf(fields: NewItem): DrawnItem | null {
		if (fields.kind === 'expression') return null;
		const item = this.itemFrom(fields, -1) as CurveItem | BoundsItem;
		return this.needsDf(item) ? null : this.drawSource(item);
	}

	/** A file or database curve with its DF taken off, as it would be once added, for ranking it
	 *  without putting it on the graph. Null when it still needs a DF. */
	compensatedPreviewOf(fields: NewItem & { kind: 'curve' }): number[] | null {
		const item = this.itemFrom(fields, -1) as CurveItem;
		return this.needsDf(item) ? null : this.compensatedValuesOf(item);
	}

	private itemFrom(fields: NewItem, tag: number): LibraryItem {
		return {
			display: 'solid',
			dashed: false,
			df: NO_COMPENSATION,
			customDf: null,
			convert: true,
			measured: false,
			target: false,
			average: null,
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
			...(which === 'after'
				? { frequencies: [...DISPLAY_GRID], values: this.withEq(measurement, resample(frequencies, curves.eq)) }
				: { frequencies: [...frequencies], values: [...curves.eq] }),
			meta: { ...$state.snapshot(this.curveOf(measurement).meta), name, domain: 'compensated' },
			history: [],
		};
		// The EQ is a change in level, so it stays around 0 dB where it was made.
		this.add({ kind: 'curve', name, source: { curve, note: MADE_BY_EQ, warnings: [] }, leveled: which !== 'eq' });
	}

	/** Removes an item. Expressions that use it are set in stone first, so they keep their curve. */
	remove(id: string): void {
		for (const user of this.usersOf(id)) this.freeze(user.id);
		this.items = this.items.filter((item) => item.id !== id);
		if (this.eq.measurementId === id) this.eq.measurementId = null;
		if (this.eq.targetId === id) this.eq.targetId = null;
		if (this.flatId === id) this.flatId = null;
		if (this.selectedId === id) this.selectedId = null;
		this.sync();
	}

	/** The expressions that use the item directly. */
	usersOf(id: string): ExpressionItem[] {
		return this.items.filter((item): item is ExpressionItem => item.kind === 'expression' && item.id !== id && this.inputsOf(item).some((input) => input.id === id));
	}

	/** Turns an expression into a plain curve of what it draws now, so the curves it used can
	 *  go. Its kind is the one most of those curves share, or the mode's. */
	freeze(id: string): void {
		const item = this.find(id);
		const drawn = this.drawn.get(id);
		if (item?.kind !== 'expression' || !drawn || drawn.error) return;
		this.items = this.items.map((each) => (each.id === id ? frozen(item, drawn, this.likelyKindOf(item), this.raw) : each));
		this.sync();
	}

	/** What kind of device an item is for. An expression is the kind most of the curves it uses
	 *  directly are, over-ear on a tie, or the mode's when they don't say. */
	likelyKindOf(item: LibraryItem): DeviceKind {
		const kind = this.kindOf(item);
		if (kind) return kind;
		const kinds = item.kind === 'expression' ? this.inputsOf(item).flatMap((input) => this.kindOf(input) ?? []) : [];
		if (kinds.length === 0) return deviceMode.deviceKind ?? 'over_ear';
		const countOf = (wanted: DeviceKind) => kinds.filter((each) => each === wanted).length;
		return KIND_TIE_ORDER.reduce((best, each) => (countOf(each) > countOf(best) ? each : best));
	}

	/** The items an expression uses directly. */
	inputsOf(item: ExpressionItem): LibraryItem[] {
		const tags = this.items.map((each) => each.tag);
		try {
			const used = references(parse(item.expression), tags);
			return this.items.filter((each) => used.includes(each.tag));
		} catch (error) {
			if (error instanceof ExpressionError) return [];
			throw error;
		}
	}

	change(id: string, settings: ItemSettings): void {
		const item = this.find(id);
		if (!item) return;
		Object.assign(item, settings);
		this.sync();
	}

	/** Shown, then hidden, then shown again. */
	cycleDisplay(id: string): void {
		const item = this.find(id);
		if (!item) return;
		this.change(id, { display: nextDisplay(item.display) });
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

	/** Turns Approximate on or off. The graphs follow it with ear-shift smoothing, so the lines
	 *  show what the EQ fits. */
	setApproximate(on: boolean): void {
		this.approximate = on;
		earShiftSmoothing.set(on);
		this.sync();
	}

	setEq(change: Partial<EqChoice>): void {
		const { targetId } = change;
		Object.assign(this.eq, change, targetId && !isLine(this.find(targetId)) ? { targetId: null } : {});
		this.sync();
	}

	/** Makes a curve the flat reference, or turns that off when it already is. */
	toggleFlat(id: string): void {
		this.flatId = this.flatId === id ? null : id;
	}

	private fittedCurveOf(item: LineItem, gap: number[] | null = null): Curve {
		const meta = $state.snapshot(this.curveOf(item).meta) as CurveMeta;
		const values = this.fittedValuesOf(item);
		return { frequencies: [...DISPLAY_GRID], values: gap ? values.map((value, point) => value + gap[point]) : values, meta: { ...meta, domain: 'compensated' }, history: [] };
	}

	/** In Preference, a target of the other kind, like an in-ear for a headphone, is aimed at as
	 *  it sits against its own kind's preference middle: this moves it by the gap from that
	 *  middle to the middle of the kind in use. Null for a target of the kind in use, outside
	 *  Preference, or without both kinds' bounds on the graph. */
	kindGapOf(item: LineItem): number[] | null {
		const kind = this.kindOf(item);
		const inUse = deviceMode.deviceKind;
		if (!graphScale.versusPreference || kind === null || kind === inUse) return null;
		const middleOf = (of: DeviceKind) => {
			const bounds = this.items.find((each) => each.kind === 'bounds' && each.catalogId !== null && !isEarId(each.catalogId) && this.kindOf(each) === of);
			const values = bounds && this.drawn.get(bounds.id)?.values;
			return values ? fillGaps(values) : null;
		};
		const own = middleOf(kind);
		const target = middleOf(inUse);
		return own && target ? subtract(target, own) : null;
	}

	/** Whether the EQ can aim at the item: one of the kind in use, or in Preference, of any
	 *  headphone kind. */
	aimable(item: LibraryItem): boolean {
		const kind = this.kindOf(item);
		if (this.inMode(item)) return true;
		return graphScale.versusPreference && kind !== null && isHeadphoneKind(kind) && this.inView(item);
	}

	/** Hands the EQ's picks to the solver. */
	private usableForEq(item: LineItem | undefined): LineItem | undefined {
		return item && !this.needsDf(item) ? item : undefined;
	}

	sync(): void {
		const measurement = this.usableForEq(this.measurement);
		const goal = this.usableForEq(this.target);
		const change: Partial<Inputs> = {
			measurement: measurement ? this.fittedCurveOf(measurement) : null,
			measurementDf: null,
			target: goal ? this.fittedCurveOf(goal, this.kindGapOf(goal)) : null,
			goalDf: null,
		};
		this.studio.update(change);
	}
}
