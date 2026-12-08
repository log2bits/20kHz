// What the EQ graph draws, all lined up so the target sits where it's drawn in the Library. Targets
// are dashed and measurements solid. The curves are drawn as measured, or as most people hear
// them when the graphs' switch says so, like every other graph. Each line turns on and off
// from the graph's key.

import type { Handle, Series, ThinLine } from '../graph/Graph.svelte';
import { DISPLAY_GRID, fillGaps, levelOf, resample, shift } from '../../lib/curveMath';
import type { Library } from '../../lib/library.svelte';
import type { Hearing } from '../graph/scene';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';

export type EqLineKey = 'target' | 'after' | 'before' | 'eqCurve' | 'filters';
export interface ShownLines {
	lines: Record<EqLineKey, boolean>;
}

/** A line's series id on the graph, which its key row shares so the key stays off it. */
export function eqSeriesId(key: EqLineKey): string {
	return `eq-${key}`;
}

export const DEFAULT_SHOWN: ShownLines = {
	lines: { target: true, after: true, before: false, eqCurve: false, filters: true },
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
const NO_GAP = DISPLAY_GRID.map(() => 0);

export interface EqLines {
	series: Series[];
	thinLines: ThinLine[];
	handles: Handle[];
	rows: EqKeyRow[];
}

/** `hear` is the graphs' ear-shift smoothing, drawn on every response, the target too. The
 *  EQ's own curve and each filter are electrical, so ears don't move them and it leaves them
 *  alone. It only changes the drawing, never what the EQ fits. */
export function eqLines(library: Library, studio: Studio, shown: ShownLines, hear: Hearing): EqLines {
	const report = studio.report;
	const curves = studio.curves;
	const solverFrequencies = report?.frequencies ?? studio.preview?.frequencies ?? [];
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	const measurement = library.measurement;
	const target = library.target;

	// Each curve's gap from what the EQ fits, zero when the EQ fits the curve as it is. Adding it
	// back draws the curve as measured.
	const measurementGap = (measurement && library.solverGapOf(measurement)) ?? NO_GAP;
	const targetGap = (target && library.solverGapOf(target)) ?? NO_GAP;
	const withGap = (fitted: number[], gap: number[]) => fitted.map((value, point) => value + gap[point]);
	const drawnTarget = target ? fillGaps(library.drawn.get(target.id)?.values ?? NOTHING) : null;

	// The solver's curves all share one level. Moving them together by the one amount that puts
	// the measured target where the Library draws it keeps every line lined up with every other.
	const center = report ? onDisplayGrid(report.center) : null;
	const solverShift = center ? (drawnTarget ? levelOf(drawnTarget) - levelOf(withGap(center, targetGap)) : -levelOf(center)) : 0;
	const fromSolver = (values: number[]) => shift(onDisplayGrid(values), solverShift);

	const series: Series[] = [];
	const rows: EqKeyRow[] = [];
	/** Adds a line and its key row, drawn when its row is on. */
	const line = (row: EqKeyRow, values: number[] | null, width: number) => {
		rows.push(row);
		if (!values || !shown.lines[row.key]) return;
		series.push({ id: eqSeriesId(row.key), label: `${row.name}, ${row.note}`, color: row.color, values, width, dash: row.dashed ? 1 : 0 });
	};

	if (target && drawnTarget) {
		const values = report ? withGap(fromSolver(report.center), targetGap) : drawnTarget;
		line({ key: 'target', name: target.name, note: 'target', title: 'The target', color: library.colorOf(target), dashed: true, thick: false }, hear(values), TARGET_WIDTH);
	}
	if (measurement) {
		const after = curves ? (report ? fromSolver(curves.after) : onDisplayGrid(curves.after)) : null;
		line({ key: 'after', name: measurement.name, note: 'with EQ', title: 'The measurement with the EQ on', color: COLORS.after, dashed: false, thick: true }, after && hear(withGap(after, measurementGap)), AFTER_WIDTH);
		const drawnMeasurement = fillGaps(library.drawn.get(measurement.id)?.values ?? NOTHING);
		const before = report ? withGap(fromSolver(report.before), measurementGap) : drawnMeasurement;
		line({ key: 'before', name: 'Before EQ', note: '', title: 'The measurement as it was, before the EQ', color: library.colorOf(measurement), dashed: false, thick: false }, hear(before), LINE_WIDTH);
		line({ key: 'eqCurve', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.eq, dashed: false, thick: false }, curves && onDisplayGrid(curves.eq), EQ_CURVE_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	} else {
		// With no headphone, the EQ itself is the thing being shaped, so its curve is the main line.
		line({ key: 'after', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.after, dashed: false, thick: true }, curves && onDisplayGrid(curves.eq), AFTER_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	}

	const filters = studio.shown?.filters ?? [];
	const thinLines = shown.lines.filters ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. That holds
	// after the measurement goes too. Set by hand, every filter is the user's, so all of them show.
	const byHand = !studio.autoEq || !studio.solved;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot), idle: isIdle(filter) }))
		.filter((handle) => byHand || !isIdle(filters[handle.slot]) || handle.slot === studio.selectedSlot);

	// Dashed targets go over the solid lines, so a close fit doesn't hide them.
	series.sort((a, b) => (a.dash ?? 0) - (b.dash ?? 0));
	return { series, thinLines, handles, rows };
}

/** The base range, grown in whole steps to fit every line, band and handle drawn. */
export function fittedDomain({ series, thinLines, handles }: EqLines): [number, number] {
	let [low, high] = BASE_DOMAIN_DB;
	const include = (value: number) => {
		if (!Number.isFinite(value)) return;
		low = Math.min(low, Math.floor(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
		high = Math.max(high, Math.ceil(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
	};
	for (const line of [...series.map((each) => each.values), ...thinLines.map((thin) => thin.values)]) line.forEach(include);
	handles.forEach((handle) => include(handle.gain));
	return [Math.max(low, high - MOST_DOMAIN_SPAN_DB), high];
}
