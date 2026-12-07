// What the EQ graph draws: the target, the measurement with the EQ on, and whichever extra
// lines are switched on, all lined up so the target sits where it's drawn in Compare.

import type { Handle, Series, ThinLine } from '../../components/Graph.svelte';
import { DISPLAY_GRID, levelOf, resample, shift, subtract } from '../../lib/curveMath';
import type { Library } from '../../lib/library.svelte';
import { COLORS } from '../../lib/plot';
import { isIdle, type Studio } from '../../lib/studio.svelte';

/** The extra lines the legend switches on and off. */
export interface ShownLines {
	before: boolean;
	eqCurve: boolean;
	filters: boolean;
	adjusted: boolean;
}

export const AFTER_ID = 'eq-after';
export const BEFORE_ID = 'eq-before';
export const EQ_CURVE_ID = 'eq-curve';
const ADJUSTED_ID = 'eq-adjusted';
const ADJUSTED_TARGET_ID = 'eq-adjusted-target';
const AFTER_WIDTH = 3;
const TARGET_WIDTH = 2.2;
const LINE_WIDTH = 2.6;
const EQ_CURVE_WIDTH = 2;
const FAINT_OPACITY = 0.4;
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
	/** Whether the EQ fit an adjusted curve rather than the measurement, for the legend to
	 *  offer drawing it. */
	hasAdjusted: boolean;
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
	if (target) {
		series.push({ id: target.id, label: target.name, color: library.colorOf(target), values: library.drawn.get(target.id)?.values ?? NOTHING, dash: 1, width: TARGET_WIDTH });
	}
	if (measurement && shown.before) {
		// Lined up where the solver put it against the target, so the after line starts from it.
		const offset = report && measurement.leveled ? levelOf(report.before, report.frequencies) - targetLevel : 0;
		series.push({ id: BEFORE_ID, label: `${measurement.name}, before`, color: library.colorOf(measurement), values: shift(library.drawn.get(measurement.id)?.values ?? NOTHING, offset), width: LINE_WIDTH, opacity: FAINT_OPACITY });
	}
	if (curves && shown.eqCurve) {
		series.push({ id: EQ_CURVE_ID, label: 'EQ curve', color: COLORS.eq, values: onDisplayGrid(curves.eq), width: EQ_CURVE_WIDTH });
	}
	const after = curves && measurement ? library.measuredAfter(measurement, solverFrequencies, curves.after) : null;
	const afterValues = after && (report ? shift(after, -targetLevel) : after);
	if (afterValues && measurement) {
		series.push({ id: AFTER_ID, label: `${measurement.name}, with EQ`, color: COLORS.after, values: afterValues, width: AFTER_WIDTH });
	}

	// What the EQ fits: both curves as most people hear them. With the EQ on, the measurement
	// lands on the target here, even where the rig's own curves keep their wiggles.
	const gap = measurement ? library.solverGapOf(measurement) : null;
	const targetGap = target ? library.solverGapOf(target) : null;
	const targetValues = target ? library.drawn.get(target.id)?.values : undefined;
	if (shown.adjusted && targetGap && targetValues && target) {
		series.push({ id: ADJUSTED_TARGET_ID, label: `${target.name}, as most hear it`, color: library.colorOf(target), values: subtract(targetValues, targetGap), dash: 1, width: TARGET_WIDTH, opacity: FAINT_OPACITY });
	}
	if (shown.adjusted && gap && afterValues && measurement) {
		series.push({ id: ADJUSTED_ID, label: `${measurement.name}, as most hear it, with EQ`, color: COLORS.after, values: subtract(afterValues, gap), width: LINE_WIDTH, dash: 1 });
	}

	const filters = studio.shown?.filters ?? [];
	const thinLines = shown.filters ? (curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })) : [];
	// After a solve, unused filters would pile up at 0 dB, so they stay in the table. Set by
	// hand, every filter is the user's, so all of them show.
	const byHand = studio.request === null;
	const handles = filters
		.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
		.filter((handle) => byHand || !isIdle(filters[handle.slot]) || handle.slot === studio.selectedSlot);

	return { series, thinLines, handles, hasAdjusted: gap !== null || targetGap !== null };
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
