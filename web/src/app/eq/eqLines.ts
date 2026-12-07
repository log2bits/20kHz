// What the EQ graph draws, all lined up so the target sits where it's drawn in Compare. Targets
// are dashed and measurements solid. The lines show either the curves the EQ fits, as most
// people hear them, or the rig's own curves, never both. Each line turns on and off from the
// legend.

import type { Handle, Series, ThinLine } from '../../components/Graph.svelte';
import { DISPLAY_GRID, fillGaps, levelOf, resample, shift, subtract } from '../../lib/curveMath';
import type { Library } from '../../lib/library.svelte';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';

/** The curves the EQ fits, or the curves as measured. */
export type EqView = 'fitted' | 'measured';
export type EqLineKey = 'target' | 'after' | 'before' | 'eqCurve' | 'filters';
export interface ShownLines {
	view: EqView;
	lines: Record<EqLineKey, boolean>;
}

export const DEFAULT_SHOWN: ShownLines = {
	view: 'fitted',
	lines: { target: true, after: true, before: false, eqCurve: false, filters: true },
};

/** A line's row in the legend. */
export interface LegendRow {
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
	rows: LegendRow[];
	/** Whether the fitted curves differ from the measured ones, so the view can switch. */
	hasFittedView: boolean;
}

export function eqLines(library: Library, studio: Studio, shown: ShownLines): EqLines {
	const report = studio.report;
	const curves = studio.curves;
	const solverFrequencies = report?.frequencies ?? studio.preview?.frequencies ?? [];
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	const measurement = library.measurement;
	const target = library.target;

	// Each curve's gap from what the EQ fits, zero when the EQ fits the curve as it is.
	const measurementGap = (measurement && library.solverGapOf(measurement)) ?? NO_GAP;
	const targetGap = (target && library.solverGapOf(target)) ?? NO_GAP;
	const measured = shown.view === 'measured';
	const withGap = (fitted: number[], gap: number[]) => fitted.map((value, point) => value + gap[point]);
	const inView = (fitted: number[], gap: number[]) => (measured ? withGap(fitted, gap) : fitted);
	const drawnTarget = target ? fillGaps(library.drawn.get(target.id)?.values ?? NOTHING) : null;

	// The solver's curves all share one level. Moving them together by the one amount that puts
	// the measured target where Compare draws it keeps every line lined up with every other.
	const center = report ? onDisplayGrid(report.center) : null;
	const solverShift = center ? (drawnTarget ? levelOf(drawnTarget) - levelOf(withGap(center, targetGap)) : -levelOf(center)) : 0;
	const fromSolver = (values: number[]) => shift(onDisplayGrid(values), solverShift);

	const series: Series[] = [];
	const rows: LegendRow[] = [];
	/** Adds a line and its legend row, drawn when its row is on. */
	const line = (row: LegendRow, values: number[] | null, width: number) => {
		rows.push(row);
		if (!values || !shown.lines[row.key]) return;
		series.push({ id: `eq-${row.key}`, label: `${row.name}, ${row.note}`, color: row.color, values, width, dash: row.dashed ? 1 : 0 });
	};

	if (target && drawnTarget) {
		const values = report ? inView(fromSolver(report.center), targetGap) : measured ? drawnTarget : subtract(drawnTarget, targetGap);
		line({ key: 'target', name: target.name, note: 'target', title: 'The target', color: library.colorOf(target), dashed: true, thick: false }, values, TARGET_WIDTH);
	}
	if (measurement) {
		const after = curves ? (report ? fromSolver(curves.after) : onDisplayGrid(curves.after)) : null;
		line({ key: 'after', name: measurement.name, note: 'with EQ', title: 'The measurement with the EQ on', color: COLORS.after, dashed: false, thick: true }, after && inView(after, measurementGap), AFTER_WIDTH);
		const drawnMeasurement = fillGaps(library.drawn.get(measurement.id)?.values ?? NOTHING);
		const before = report ? inView(fromSolver(report.before), measurementGap) : measured ? drawnMeasurement : subtract(drawnMeasurement, measurementGap);
		line({ key: 'before', name: 'Before EQ', note: '', title: 'The measurement as it was, before the EQ', color: library.colorOf(measurement), dashed: false, thick: false }, before, LINE_WIDTH);
		line({ key: 'eqCurve', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.eq, dashed: false, thick: false }, curves && onDisplayGrid(curves.eq), EQ_CURVE_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	}

	const filters = studio.shown?.filters ?? [];
	const thinLines = shown.lines.filters ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. Set by
	// hand, every filter is the user's, so all of them show.
	const byHand = studio.request === null;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
		.filter((handle) => byHand || !isIdle(filters[handle.slot]) || handle.slot === studio.selectedSlot);

	// Dashed targets go over the solid lines, so a close fit doesn't hide them.
	series.sort((a, b) => (a.dash ?? 0) - (b.dash ?? 0));
	const hasFittedView = measurementGap !== NO_GAP || targetGap !== NO_GAP;
	return { series, thinLines, handles, rows, hasFittedView };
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
