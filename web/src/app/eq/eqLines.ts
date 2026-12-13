// What the EQ graph draws, all lined up so the target sits where it's drawn in the Library. Targets
// are dashed and measurements solid. Like the Library, the graph draws its curves vs preference,
// vs neutral or as measured, and as most people hear them when the graphs' switch says so. Each
// line turns on and off from the graph's key.

import type { Band, Handle, Series, ThinLine } from '../graph/Graph.svelte';
import { DISPLAY_GRID, fillGaps, levelOf, resample, shift, subtract } from '../../lib/curveMath';
import type { Library } from '../../lib/library.svelte';
import { averageBandOf, flatReference, SHARED_BAND_NAME, type Hearing } from '../graph/scene';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';

export type EqLineKey = 'bounds' | 'target' | 'after' | 'before' | 'eqCurve' | 'filters';
export interface ShownLines {
	lines: Record<EqLineKey, boolean>;
}

/** A line's series id on the graph, which its key row shares so the key stays off it. */
export function eqSeriesId(key: EqLineKey): string {
	return `eq-${key}`;
}

export const DEFAULT_SHOWN: ShownLines = {
	lines: { bounds: true, target: true, after: true, before: false, eqCurve: false, filters: true },
};

/** A line's row in the graph's key. */
export interface EqKeyRow {
	key: EqLineKey;
	name: string;
	/** What the line is, after its name. */
	note: string;
	title: string;
	color: string;
	dashed: boolean;
	thick: boolean;
	/** Drawn as a shaded band rather than a line. */
	band?: boolean;
}

const AFTER_WIDTH = 3;
const TARGET_WIDTH = 2.2;
const LINE_WIDTH = 2.6;
const EQ_CURVE_WIDTH = 2;
/** The graph shows at least this range, and grows in whole steps past it. */
export const BASE_DOMAIN_DB: [number, number] = [-20, 20];
const DOMAIN_STEP_DB = 5;
/** A treble rolloff past 16 kHz can fall 40 dB. The scale stops this far under its top rather than squash the rest. */
const MOST_DOMAIN_SPAN_DB = 40;
const NOTHING = DISPLAY_GRID.map(() => NaN);

const ZEROS = DISPLAY_GRID.map(() => 0);

/** Where the graph's scale puts the curves: under `REFERENCE`, the line they're drawn against,
 *  and under `ADDED_DF`, what every response gets added for As measured. Both ease when the
 *  scale changes, so they're kept apart from the curves, which move with every drag. */
export type EqFrame = ReadonlyMap<string, number[]>;
const REFERENCE = 'reference';
const ADDED_DF = 'addedDf';

/** The frame the graph's scale asks for now. The reference is the one the Library draws
 *  against. As measured puts the headphone's own DF on every response, the target and bounds
 *  too, so they all read the way its rig measured them and the EQ'd line still meets the
 *  target. The DF's level is taken out, so switching only changes the lines' shapes. Outside
 *  As measured, or with no headphone, it adds zeros, so switching has somewhere to ease from. */
export function eqFrame(library: Library, hear: Hearing): Map<string, number[]> {
	return new Map([
		[REFERENCE, flatReference(library, hear)],
		[ADDED_DF, headphoneDf(library)],
	]);
}

/** The headphone's DF as the Library draws it as measured, at a median level of 0 dB. */
function headphoneDf(library: Library): number[] {
	const measurement = library.measurement;
	if (!measurement || library.drawnOnGraph === library.drawn) return ZEROS;
	const compensated = fillGaps(library.drawn.get(measurement.id)?.values ?? NOTHING);
	const measured = fillGaps(library.drawnOnGraph.get(measurement.id)?.values ?? NOTHING);
	const df = measured.map((value, point) => (Number.isFinite(value - compensated[point]) ? value - compensated[point] : 0));
	return shift(df, -levelOf(df));
}

export interface EqLines {
	series: Series[];
	bands: Band[];
	thinLines: ThinLine[];
	handles: Handle[];
	rows: EqKeyRow[];
}

/** `hear` is the graphs' ear-shift smoothing, drawn on every response, the target too. `frame`
 *  places every response for the graph's scale. The EQ's own curve and each filter are
 *  electrical, so neither ears nor the scale move them. Both only change the drawing, never
 *  what the EQ fits. With `bypassed`, No EQ is playing, so the EQ draws flat with no target,
 *  handles or filter lines. */
export function eqLines(library: Library, studio: Studio, shown: ShownLines, hear: Hearing, frame: EqFrame, bypassed: boolean): EqLines {
	const report = studio.report;
	const curves = studio.curves;
	const solverFrequencies = report?.frequencies ?? studio.preview?.frequencies ?? [];
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	const measurement = library.measurement;
	// No EQ aims at nothing, so it draws no target.
	const target = bypassed ? undefined : library.target;

	// The solver fits copies of the curves that can be averaged over ears and smoothed. From
	// those only the EQ is drawn. The lines are the curves in full detail, so Approximate
	// doesn't change them.
	const playingEq = curves ? onDisplayGrid(curves.eq) : null;
	const eq = playingEq && bypassed ? playingEq.map(() => 0) : playingEq;
	// A target of the other kind, in Preference, sits on the kind in use's middle, as it's aimed at.
	const gap = target ? library.kindGapOf(target) : null;
	const moved = (values: number[] | null) => (values && gap ? values.map((value, point) => value + gap[point]) : values);
	const drawnTarget = target ? moved(fillGaps(library.drawn.get(target.id)?.values ?? NOTHING)) : null;
	const fullTarget = target ? (moved(library.compensatedValuesOf(target)) ?? drawnTarget) : null;
	// The solver's levels all share one frame. Moving every line by the one amount that puts the
	// target where the Library draws it keeps each lined up with the others.
	const levelShift = report && drawnTarget && fullTarget ? levelOf(drawnTarget) - levelOf(fullTarget) : 0;

	const reference = frame.get(REFERENCE) ?? ZEROS;
	const addedDf = frame.get(ADDED_DF) ?? ZEROS;
	/** A response as the graph draws it: with the headphone's DF when the scale says so, heard,
	 *  then against the reference. Electrical lines added on top go in `extra`. */
	const placedOnGraph = (values: number[], extra: number[][] = []) => {
		const heard = hear(values.map((value, point) => value + addedDf[point]));
		return subtract(heard.map((value, point) => extra.reduce((sum, line) => sum + line[point], value)), reference);
	};

	const series: Series[] = [];
	const rows: EqKeyRow[] = [];
	/** Adds a line and its key row, drawn when its row is on. */
	const line = (row: EqKeyRow, values: number[] | null, width: number) => {
		rows.push(row);
		if (!values || !shown.lines[row.key]) return;
		series.push({ id: eqSeriesId(row.key), label: `${row.name}, ${row.note}`, color: row.color, values, width, dash: row.dashed ? 1 : 0 });
	};

	// The preference bounds the Library shows in this mode, as it draws them, shade and level
	// alike. Its levels are the frame every line here is placed in. In Preference that's the
	// average of every kind's, as wide as they are on average.
	const bands: Band[] = [];
	const average = averageBandOf(library, library.drawn);
	const bounds = average?.item ?? library.items.find((item) => item.kind === 'bounds' && library.shownAs(item) !== 'hidden');
	const drawnBounds = average ?? (bounds && library.drawn.get(bounds.id));
	if (bounds && drawnBounds?.upper && drawnBounds.lower) {
		const color = library.colorOf(bounds);
		const name = average ? SHARED_BAND_NAME : bounds.name;
		rows.push({ key: 'bounds', name, note: '', title: 'The range most listeners prefer', color, dashed: false, thick: false, band: true });
		if (shown.lines.bounds) bands.push({ id: eqSeriesId('bounds'), label: name, upper: placedOnGraph(fillGaps(drawnBounds.upper)), lower: placedOnGraph(fillGaps(drawnBounds.lower)), color });
	}

	if (target && drawnTarget) {
		const values = report && fullTarget ? shift(fullTarget, levelShift) : drawnTarget;
		// With Auto EQ on, pinned filters add to the target it fits, so they're drawn on it too.
		// They're electrical, so they go on after the ears.
		const pinned = studio.autoEq && curves ? studio.locks.flatMap((lock) => (curves.filters[lock.slot] ? [onDisplayGrid(curves.filters[lock.slot])] : [])) : [];
		const shaped = placedOnGraph(values, pinned);
		const note = pinned.length > 0 ? 'target, with pins' : 'target';
		line({ key: 'target', name: target.name, note, title: 'The target', color: library.colorOf(target), dashed: true, thick: false }, shaped, TARGET_WIDTH);
	}
	if (measurement) {
		const drawnMeasurement = fillGaps(library.drawn.get(measurement.id)?.values ?? NOTHING);
		const fullMeasurement = library.compensatedValuesOf(measurement) ?? drawnMeasurement;
		// With a goal, each line sits at the level that lines it up best with the target as drawn,
		// not the solver's level, which comes from its smoothed copies.
		const fitRange = [studio.inputs.fitMinHz, studio.inputs.fitMaxHz] as const;
		const placed = (values: number[]) => (report && fullTarget ? shift(values, meanGap(fullTarget, values, fitRange) + levelShift) : values);
		const measured = report ? fullMeasurement : drawnMeasurement;
		const after = eq && placed(measured.map((value, point) => value + eq[point]));
		line({ key: 'after', name: measurement.name, note: bypassed ? 'no EQ' : 'with EQ', title: 'The measurement with the EQ on', color: COLORS.after, dashed: false, thick: true }, after && placedOnGraph(after), AFTER_WIDTH);
		const before = placed(measured);
		line({ key: 'before', name: 'Before EQ', note: '', title: 'The measurement as it was, before the EQ', color: library.colorOf(measurement), dashed: false, thick: false }, placedOnGraph(before), LINE_WIDTH);
		line({ key: 'eqCurve', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.eq, dashed: false, thick: false }, eq, EQ_CURVE_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	} else {
		// With no headphone, the EQ itself is the thing being shaped, so its curve is the main line.
		line({ key: 'after', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.after, dashed: false, thick: true }, eq, AFTER_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	}

	const filters = bypassed ? [] : (studio.shown?.filters ?? []);
	const thinLines = shown.lines.filters && !bypassed ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. That holds
	// after the measurement goes too. Set by hand, every filter is the user's, so all of them show.
	const byHand = !studio.autoEq || !studio.solved;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot), idle: isIdle(filter) }))
		.filter((handle) => byHand || !isIdle(filters[handle.slot]) || handle.slot === studio.selectedSlot);

	// The target is added first, so it's drawn under the other lines.
	return { series, bands, thinLines, handles, rows };
}

/** How far `target` sits above `curve` on average, over the display grid points inside `range`. */
function meanGap(target: number[], curve: number[], range: readonly [number, number]): number {
	let total = 0;
	let count = 0;
	DISPLAY_GRID.forEach((frequency, point) => {
		const gap = target[point] - curve[point];
		if (frequency < range[0] || frequency > range[1] || !Number.isFinite(gap)) return;
		total += gap;
		count += 1;
	});
	return count > 0 ? total / count : 0;
}

/** The base range, grown in whole steps to fit every line, band and handle drawn. */
export function fittedDomain({ series, bands, thinLines, handles }: EqLines): [number, number] {
	let [low, high] = BASE_DOMAIN_DB;
	const include = (value: number) => {
		if (!Number.isFinite(value)) return;
		low = Math.min(low, Math.floor(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
		high = Math.max(high, Math.ceil(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
	};
	for (const line of [...series.map((each) => each.values), ...bands.flatMap((band) => [band.upper, band.lower]), ...thinLines.map((thin) => thin.values)]) line.forEach(include);
	handles.forEach((handle) => include(handle.gain));
	return [Math.max(low, high - MOST_DOMAIN_SPAN_DB), high];
}
