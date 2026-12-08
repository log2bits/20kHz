// What the EQ graph draws, all lined up so the target sits where it's drawn in the Library. Targets
// are dashed and measurements solid. The curves are drawn as measured, or as most people hear
// them when the graphs' switch says so, like every other graph. Each line turns on and off
// from the graph's key.

import type { Handle, Series, ThinLine } from '../graph/Graph.svelte';
import { DISPLAY_GRID, fillGaps, levelOf, resample, shift } from '../../lib/curveMath';
import type { Library, LineItem } from '../../lib/library.svelte';
import type { Hearing } from '../graph/scene';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';
import { chainResponseDb } from '../../lib/biquad';
import type { Filter } from '../../lib/types';

/** Another preset to draw faintly next to the one being edited, for comparing. */
export interface OtherPreset {
	id: string;
	name: string;
	filters: Filter[];
}

/** Other presets sit back like the curves that go into an average. */
const OTHER_PRESET_OPACITY = 0.28;
const RESPONSE_SAMPLE_RATE = 48000;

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

/** The EQ's own curve and each filter are electrical, so ears don't move them and `hear` leaves
 *  them alone. A curve whose Approximate is off, like a target by default, is drawn as is. */
export function eqLines(library: Library, studio: Studio, shown: ShownLines, hear: Hearing, others: OtherPreset[] = []): EqLines {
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
	const hearIf = (item: LineItem | undefined, values: number[]) => (item?.answers.accountsForEars ? hear(values) : values);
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
		line({ key: 'target', name: target.name, note: 'target', title: 'The target', color: library.colorOf(target), dashed: true, thick: false }, hearIf(target, values), TARGET_WIDTH);
	}
	if (measurement) {
		const after = curves ? (report ? fromSolver(curves.after) : onDisplayGrid(curves.after)) : null;
		line({ key: 'after', name: measurement.name, note: 'with EQ', title: 'The measurement with the EQ on', color: COLORS.after, dashed: false, thick: true }, after && hearIf(measurement, withGap(after, measurementGap)), AFTER_WIDTH);
		if (after && shown.lines.after && others.length > 0) {
			// Each other preset is drawn as this one's line plus how its EQ differs, so all of them
			// share this line's level.
			const current = chainResponseDb(studio.shown?.filters ?? [], 0, DISPLAY_GRID, RESPONSE_SAMPLE_RATE);
			for (const other of others) {
				const response = chainResponseDb(other.filters, 0, DISPLAY_GRID, RESPONSE_SAMPLE_RATE);
				const values = withGap(after, measurementGap).map((value, point) => value + response[point] - current[point]);
				series.push({ id: `eq-preset-${other.id}`, label: `${other.name}, with EQ`, color: COLORS.after, values: hearIf(measurement, values), width: LINE_WIDTH, opacity: OTHER_PRESET_OPACITY });
			}
		}
		const drawnMeasurement = fillGaps(library.drawn.get(measurement.id)?.values ?? NOTHING);
		const before = report ? withGap(fromSolver(report.before), measurementGap) : drawnMeasurement;
		line({ key: 'before', name: 'Before EQ', note: '', title: 'The measurement as it was, before the EQ', color: library.colorOf(measurement), dashed: false, thick: false }, hearIf(measurement, before), LINE_WIDTH);
		line({ key: 'eqCurve', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.eq, dashed: false, thick: false }, curves && onDisplayGrid(curves.eq), EQ_CURVE_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, thick: false });
	}

	const filters = studio.shown?.filters ?? [];
	const thinLines = shown.lines.filters ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. That holds
	// after the measurement goes too. Set by hand, every filter is the user's, so all of them show.
	const byHand = !studio.autoEq || !studio.solved;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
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
