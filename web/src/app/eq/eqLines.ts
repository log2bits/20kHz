// What the EQ graph draws, all lined up so the target sits where it's drawn in Compare. Targets
// are dashed and measurements solid. The curves the EQ fits, as most people hear them, are
// drawn full strength, and the rig's own curves dimmed behind them. Each line is shown, dimmed
// or hidden from the legend.

import type { Handle, Series, ThinLine } from '../../components/Graph.svelte';
import { DISPLAY_GRID, levelOf, resample, shift, subtract } from '../../lib/curveMath';
import type { Display, Library } from '../../lib/library.svelte';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';
import { FAINT_OPACITY } from '../graph/scene';

export type EqLineKey = 'fittedAfter' | 'measuredAfter' | 'fittedTarget' | 'measuredTarget' | 'before' | 'eqCurve' | 'filters';
export type ShownLines = Record<EqLineKey, Display>;

export const DEFAULT_SHOWN: ShownLines = {
	fittedAfter: 'solid',
	measuredAfter: 'faint',
	fittedTarget: 'solid',
	measuredTarget: 'faint',
	before: 'hidden',
	eqCurve: 'hidden',
	filters: 'solid',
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
	/** The displays a click steps through. Each filter's thin line can't dim. */
	cycle: Display[];
}

const FULL_CYCLE: Display[] = ['solid', 'faint', 'hidden'];
const ON_OFF: Display[] = ['solid', 'hidden'];
const OPACITY: Record<Display, number> = { solid: 1, faint: FAINT_OPACITY, hidden: 0 };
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

export interface EqLines {
	series: Series[];
	thinLines: ThinLine[];
	handles: Handle[];
	rows: LegendRow[];
}

export function eqLines(library: Library, studio: Studio, shown: ShownLines): EqLines {
	const report = studio.report;
	const curves = studio.curves;
	const solverFrequencies = report?.frequencies ?? studio.preview?.frequencies ?? [];
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	const measurement = library.measurement;
	const target = library.target;
	// The target's level from 200 Hz to 2 kHz comes off the EQ's lines, so they sit on it as drawn.
	const targetLevel = report ? levelOf(report.center, report.frequencies) : 0;

	const series: Series[] = [];
	const rows: LegendRow[] = [];
	/** Adds a line and its legend row, drawn as its row says. */
	const line = (row: LegendRow, values: number[] | null, width: number) => {
		rows.push(row);
		const display = shown[row.key];
		if (!values || display === 'hidden') return;
		series.push({ id: `eq-${row.key}`, label: `${row.name}, ${row.note}`, color: row.color, values, width, dash: row.dashed ? 1 : 0, opacity: OPACITY[display] });
	};

	// Each curve's gap from what the EQ fits. Null when the EQ fits the curve as it is, and then
	// the curve is drawn once, full strength.
	const gap = measurement ? library.solverGapOf(measurement) : null;
	const targetGap = target ? library.solverGapOf(target) : null;

	if (target) {
		const drawn = library.drawn.get(target.id)?.values ?? NOTHING;
		const color = library.colorOf(target);
		const fittedRow = { key: 'fittedTarget' as const, name: target.name, color, dashed: true, cycle: FULL_CYCLE };
		if (targetGap) {
			line({ ...fittedRow, note: 'target, as most hear it', title: 'The target as the EQ fits it, adjusted for what the data knows about measurements and ears' }, subtract(drawn, targetGap), TARGET_WIDTH);
			line({ ...fittedRow, key: 'measuredTarget', note: 'target, as measured', title: 'The target as it is' }, drawn, TARGET_WIDTH);
		} else {
			line({ ...fittedRow, note: 'target', title: 'The target' }, drawn, TARGET_WIDTH);
		}
	}
	if (measurement) {
		const after = curves ? library.measuredAfter(measurement, solverFrequencies, curves.after) : null;
		const afterValues = after && (report ? shift(after, -targetLevel) : after);
		const fittedRow = { key: 'fittedAfter' as const, name: measurement.name, color: COLORS.after, dashed: false, cycle: FULL_CYCLE };
		if (gap) {
			line({ ...fittedRow, note: 'with EQ, as most hear it', title: 'The curve the EQ fits, with the EQ on, adjusted for what the data knows about measurements and ears' }, afterValues && subtract(afterValues, gap), AFTER_WIDTH);
			line({ ...fittedRow, key: 'measuredAfter', note: 'with EQ, as measured', title: 'The measurement as it is, with the EQ on' }, afterValues, AFTER_WIDTH);
		} else {
			line({ ...fittedRow, note: 'with EQ', title: 'The measurement with the EQ on' }, afterValues, AFTER_WIDTH);
		}
		// Lined up where the solver put it against the target, so the after line starts from it.
		const offset = report && measurement.leveled ? levelOf(report.before, report.frequencies) - targetLevel : 0;
		line(
			{ key: 'before', name: 'Before EQ', note: '', title: 'The measurement as it was, before the EQ', color: library.colorOf(measurement), dashed: false, cycle: FULL_CYCLE },
			shift(library.drawn.get(measurement.id)?.values ?? NOTHING, offset),
			LINE_WIDTH,
		);
		line({ key: 'eqCurve', name: 'EQ curve', note: '', title: "The EQ's own curve, every filter added up", color: COLORS.eq, dashed: false, cycle: FULL_CYCLE }, curves && onDisplayGrid(curves.eq), EQ_CURVE_WIDTH);
		rows.push({ key: 'filters', name: 'Each filter', note: '', title: "Each filter's own curve", color: 'var(--text-quiet)', dashed: false, cycle: ON_OFF });
	}

	const filters = studio.shown?.filters ?? [];
	const thinLines = shown.filters !== 'hidden' ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. Set by
	// hand, every filter is the user's, so all of them show.
	const byHand = studio.request === null;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
		.filter((handle) => byHand || !isIdle(filters[handle.slot]) || handle.slot === studio.selectedSlot);

	// Dimmed lines go under the full-strength ones.
	series.sort((a, b) => (a.opacity ?? 1) - (b.opacity ?? 1));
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
