// The curves on the graph. Any curve can be shown solid, faint or hidden, DF compensated,
// converted to read like a B&K 5128, smoothed, or made the flat reference the others are
// drawn against. Expression curves do
// math on the others. The EQ picks one as its measurement and another as its target.

import { colorsByStart } from './curveColors';
import { applySmoothing, DISPLAY_GRID, fillGaps, levelOf, onDisplayGrid, PSYCHOACOUSTIC, resample, shift, subtract, type Smoothing } from './curveMath';
import { estimateSd, estimatedResponse, measurementSd, type ResponseModel } from './responseEstimate';
import { EAR_SHIFT_SD_STEPS, LISTENER_SD } from './listenerSpread';
import { averagedOverShifts } from './earShifts';
import { combinedSd, countedFor, NO_ANSWERS, type CurveAnswers, type ErrorPart } from './errorKinds';
import { evaluate, ExpressionError, parse, references } from './expression';
import { frozen } from './freeze';
import type { LoadedCurve } from './loading';
import { adjustmentCurve, hasAdjustments, NO_ADJUSTMENTS, type Adjustments } from './targetAdjust';
import type { Inputs } from './request';
import type { Setup } from './setup.svelte';
import type { Studio } from './studio.svelte';
import type { DfStatus } from './database.svelte';
import { deviceMode } from './deviceMode.svelte';
import type { Curve, CurveMeta, DeviceKind, RigConversion } from './types';

export const NO_COMPENSATION = 'none';
export const CUSTOM_COMPENSATION = 'custom';
/** 1/N octave, 0 for none, or psychoacoustic like REW's. */
export const SMOOTHING_CHOICES: Smoothing[] = [0, 3, 6, 12, 24, 48, PSYCHOACOUSTIC];
/** Light enough to keep every real feature, enough to take the measurement noise off. */
export const DEFAULT_SMOOTHING = 24;

/** Bounds pull the EQ toward their middle. */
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
	/** For a product's or brand's average, what it was made from. */
	average: AverageOf | null;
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
	/** What only the user knows about it, which picks the errors the EQ allows for. */
	answers: CurveAnswers;
}
/** What a product's or brand's average was made from. */
export interface AverageOf {
	measurements: number;
	/** For a brand's average, how many products. Each product's measurements are averaged
	 *  first, so one measured often doesn't outweigh the rest. */
	products: number | null;
	/** How many sites measured them. A site's curves agree with each other more than with
	 *  other sites', so the estimate counts sites. */
	sites: number;
	/** How many of the measurements were converted to the 5128 after each DF. */
	converted: { df: string; count: number }[];
	/** Every one read like its kind's reference rig, on it or converted to it. */
	inReference: boolean;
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
export type ItemSettings = Partial<Pick<ItemCommon, 'name' | 'display' | 'dashed' | 'convert' | 'smoothing' | 'leveled' | 'adjust' | 'answers'>> & { expression?: string };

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
	/** Fits the likeliest response of the headphone behind a measurement rather than the
	 *  measurement itself, which trusts it less where measurements of one headphone disagree. */
	estimate: boolean;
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

/** A curve with bass, tilt, treble and ear gain added. */
function withAdjustments(curve: Curve, adjust: Adjustments): Curve {
	if (!hasAdjustments(adjust)) return curve;
	const added = adjustmentCurve(adjust, curve.frequencies);
	return { ...curve, values: curve.values.map((value, index) => value + added[index]) };
}

export class Library {
	items = $state<LibraryItem[]>([]);
	eq = $state<EqChoice>({ measurementId: null, targetId: null, estimate: true });
	/** What products measure like and how much one measurement says, per category, on the
	 *  display grid. */
	responseModels = $state.raw<Partial<Record<SpreadCategory, ResponseModel>>>({});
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

	/** The item's DF on the display grid. A converted DF is a new curve each time, so these are
	 *  kept by what they're made from, until the DF list or the conversions change. */
	private dfOnGrid(item: LibraryItem): number[] | null {
		const kind = this.kindOf(item);
		if (!kind || this.raw) return null;
		if (item.df === CUSTOM_COMPENSATION) return item.customDf ? onDisplayGrid(item.customDf.curve) : null;
		const convert = this.convertToReference && item.convert;
		const { compensations, conversions } = this.setup;
		if (this.dfCache.compensations !== compensations || this.dfCache.conversions !== conversions) this.dfCache = { compensations, conversions, values: new Map() };
		const key = `${item.df} ${kind} ${convert}`;
		if (!this.dfCache.values.has(key)) {
			const curve = this.compensationCurve(item.df, kind, convert);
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

	/** A compensated curve with a DF put back on, so it reads like that DF's rig and Raw can
	 *  show it that way. The library takes the DF off again everywhere else. */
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

	/** Whether the item reads like its kind's reference rig with its DF off, where the database's
	 *  models live. */
	private inReferenceDomain(item: CurveItem): boolean {
		if (item.average) return item.average.inReference;
		const kind = this.kindOf(item);
		return kind !== null && (this.isConverted(item) || item.df === this.referenceDfOf(kind));
	}

	/** The item as the solver gets it: what most listeners likely hear from it, when there's
	 *  anything to go on, otherwise the curve itself. */
	solverCurveOf(item: LineItem): Curve {
		const expected = item.kind === 'curve' ? this.expectedOf(item) : null;
		if (item.kind !== 'curve' || !expected) return this.curveOf(item);
		return withAdjustments({ ...item.source.curve, frequencies: [...DISPLAY_GRID], values: expected }, item.adjust);
	}

	/** How far the measurement sits above what the solver gets for it, on the display grid, so a
	 *  result fit to that can be drawn on the measurement. Null when they're the same. */
	solverGapOf(item: LineItem): number[] | null {
		const expected = item.kind === 'curve' ? this.expectedOf(item) : null;
		return item.kind === 'curve' && expected ? subtract(onDisplayGrid(item.source.curve), expected) : null;
	}

	/** How unsure the item's estimate is at each point on the display grid, as an SD in dB, or
	 *  null when it isn't estimated. */
	estimateSdOf(item: LineItem): number[] | null {
		const estimating = item.kind === 'curve' ? this.estimatingWith(item) : null;
		return estimating && estimateSd(estimating.model, estimating.siteCount);
	}

	/** What most listeners likely hear from the item, with its DF back on, on the display grid:
	 *  its likeliest response when estimating, averaged over how ears move its peaks and dips
	 *  when ears count. Null when neither applies. */
	private expectedOf(item: CurveItem): number[] | null {
		const estimating = this.estimatingWith(item);
		const averaging = this.averagesEars(item);
		if (!estimating && !averaging) return null;
		const df = this.dfOnGrid(item) ?? DISPLAY_GRID.map(() => 0);
		let compensated = subtract(onDisplayGrid(item.source.curve), df);
		if (estimating) compensated = estimatedResponse(compensated, estimating.model, estimating.siteCount);
		if (averaging) compensated = averagedOverShifts(compensated, EAR_SHIFT_SD_STEPS);
		return compensated.map((value, point) => value + df[point]);
	}

	/** Whether the EQ fits the item as heard through listeners' ears rather than the rig's: the
	 *  measurement being EQ'd, when its ears count against the goal. */
	private averagesEars(item: LineItem): boolean {
		const goal = this.target;
		if (item.id !== this.eq.measurementId || !goal || !countedFor(item.answers).ears) return false;
		return this.errorPartsOf(item, goal).some((part) => part.kind === 'ears');
	}

	/** Whether the EQ fits the best guess for the item. Never for your own pair, whose bumps
	 *  are its own. */
	estimates(item: LineItem): boolean {
		return this.eq.estimate && !item.answers.ownPair;
	}

	/** Whether the database has a model for the item, so the questions about it change anything. */
	hasModel(item: LineItem): boolean {
		return item.kind === 'curve' && this.modelFor(item) !== null;
	}

	/** The model the item is estimated with and how many sites it averages, or null when it's
	 *  used as measured. */
	private estimatingWith(item: CurveItem): { model: ResponseModel; siteCount: number } | null {
		return this.estimates(item) ? this.modelFor(item) : null;
	}

	/** The database's model for the item's kind and how many sites it averages, when the item
	 *  reads like the reference rig, where the model lives. Speakers and Raw have none. */
	private modelFor(item: CurveItem): { model: ResponseModel; siteCount: number } | null {
		if (!deviceMode.deviceKind) return null;
		const kind = this.kindOf(item);
		const model = kind && this.inReferenceDomain(item) ? this.responseModels[categoryOf(kind)] : undefined;
		return model ? { model, siteCount: item.average?.sites ?? item.answers.sites } : null;
	}

	/** How far the product may sit from the curve the solver gets for it, as an SD in dB on the
	 *  display grid: the estimate's own SD, or the sites' spread when it's used as measured.
	 *  Null without a model. */
	productSdOf(item: LineItem): number[] | null {
		const modeled = item.kind === 'curve' ? this.modelFor(item) : null;
		if (!modeled) return null;
		return this.estimates(item) ? estimateSd(modeled.model, modeled.siteCount) : measurementSd(modeled.model, modeled.siteCount);
	}

	/** Each kind of error known for EQing `measurement` toward `goal`, as an SD in dB on the
	 *  display grid. The measurement's own uncertainty and one unit's difference from the typical
	 *  one come from the database's model. A measured goal brings its own uncertainty, since
	 *  nobody owns that unit. Ears only count against a target curve for over-ears. Matching one
	 *  headphone to another on the same head, the ears move both alike, so they mostly cancel.
	 *  In-ears skip the pinna the ear data is about, and Raw draws curves as they came, so
	 *  neither gets it. */
	errorPartsOf(measurement: LineItem, goal: LineItem): ErrorPart[] {
		const goalIsMeasured = goal.kind === 'curve' && (goal.measured || goal.average !== null);
		const modeled = measurement.kind === 'curve' ? this.modelFor(measurement) : null;
		const measurementSd = this.productSdOf(measurement);
		const goalSd = goalIsMeasured ? this.productSdOf(goal) : null;
		const parts: (ErrorPart | null)[] = [
			measurementSd && { kind: 'measurement', sd: measurementSd },
			modeled && { kind: 'unit', sd: modeled.model.withinSd },
			goalSd && { kind: 'goal', sd: goalSd },
			deviceMode.deviceKind !== null && !goalIsMeasured && this.kindOf(measurement) === 'over_ear' ? { kind: 'ears', sd: LISTENER_SD } : null,
		];
		return parts.filter((part) => part !== null);
	}

	/** The SD of what no EQ takes out, from the kinds of error picked, or null when nothing is
	 *  known about any of them. With every kind switched off, it's the floor. */
	spreadOf(measurement: LineItem, goal: LineItem): number[] | null {
		const parts = this.errorPartsOf(measurement, goal);
		return parts.length === 0 ? null : combinedSd(parts, countedFor(measurement.answers));
	}

	setConvertToReference(on: boolean): void {
		this.convertToReference = on;
		this.sync();
	}

	/** Raw draws every curve as it came, with no DF taken off. */
	private get raw(): boolean {
		return deviceMode.current === 'raw';
	}

	/** Whether the mode shown takes this item. Raw takes everything, and an expression mixes
	 *  others, so it goes anywhere. */
	inMode(item: LibraryItem): boolean {
		const wanted = deviceMode.deviceKind;
		const kind = this.kindOf(item);
		return wanted === null || kind === null || kind === wanted;
	}

	/** How the item is drawn right now: as set, or hidden when the mode leaves it out. */
	shownAs(item: LibraryItem): Display {
		return this.inMode(item) ? item.display : 'hidden';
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
		const dfValues = this.dfOnGrid(item);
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
		const isBounds = fields.kind === 'bounds';
		const item = {
			display: isBounds ? 'faint' : 'solid',
			dashed: isBounds,
			df: NO_COMPENSATION,
			customDf: null,
			convert: true,
			measured: false,
			average: null,
			smoothing: fields.kind === 'expression' ? 0 : DEFAULT_SMOOTHING,
			leveled: true,
			adjust: { ...NO_ADJUSTMENTS },
			catalogId: null,
			dfStatus: null,
			link: null,
			answers: { ...NO_ANSWERS },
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
		this.eq = { measurementId: null, targetId: null, estimate: this.eq.estimate, ...eq };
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
			...(which === 'after'
				? { frequencies: [...DISPLAY_GRID], values: this.measuredAfter(measurement, frequencies, curves.after) }
				: { frequencies: [...frequencies], values: [...curves.eq] }),
			meta: { ...$state.snapshot(this.curveOf(measurement).meta), name, domain: 'compensated' },
			history: [],
		};
		// The EQ is a change in level, so it stays around 0 dB where it was made.
		this.add({ kind: 'curve', name, source: { curve, note: MADE_BY_EQ, warnings: [] }, leveled: which !== 'eq' });
	}

	/** The measurement with the EQ on, on the display grid, from the solver's `after` on
	 *  `frequencies`. When the solver fit an estimate, the measurement's own gap from it goes
	 *  back on, so it shows what the EQ left alone. */
	measuredAfter(measurement: LineItem, frequencies: number[], after: number[]): number[] {
		const onGrid = resample(frequencies, after);
		const gap = this.solverGapOf(measurement);
		return gap ? onGrid.map((value, point) => value + gap[point]) : onGrid;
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
		const kinds = this.inputsOf(item).map((input) => this.kindOf(input)).filter((kind) => kind !== null);
		const overEars = kinds.filter((kind) => kind === 'over_ear').length;
		const kind = kinds.length > 0 ? (overEars * 2 >= kinds.length ? 'over_ear' : 'iem') : (deviceMode.deviceKind ?? 'over_ear');
		this.items = this.items.map((each) => (each.id === id ? frozen(item, drawn, kind, this.raw) : each));
		this.sync();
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
		const { targetId } = change;
		Object.assign(this.eq, change, targetId && !isLine(this.find(targetId)) ? { targetId: null } : {});
		this.sync();
	}

	/** Makes a curve the flat reference, or turns that off when it already is. */
	toggleFlat(id: string): void {
		this.flatId = this.flatId === id ? null : id;
	}

	/** Hands the EQ's picks to the solver. */
	sync(): void {
		const measurement = this.measurement;
		const goal = this.target;
		const snapshot = (curve: Curve | null | undefined) => (curve ? ($state.snapshot(curve) as Curve) : null);
		const change: Partial<Inputs> = {
			measurement: measurement ? snapshot(this.solverCurveOf(measurement)) : null,
			measurementDf: measurement ? snapshot(this.dfCurve(measurement)) : null,
			// A measured target gets estimated like the measurement. A target curve is what it is.
			target: goal ? snapshot(goal.kind === 'curve' && goal.measured ? this.solverCurveOf(goal) : this.curveOf(goal)) : null,
			goalDf: goal ? snapshot(this.dfCurve(goal)) : null,
			spread: measurement && goal ? this.spreadOf(measurement, goal) : null,
		};
		this.studio.update(change);
	}
}
