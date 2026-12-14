// What the Measure tab's graph draws: each measurement on show, its distortion as a level under
// it when asked, and the RTA. The y range follows what's drawn, since measurements in dBFS
// and dB SPL sit 100 dB apart.

import { applySmoothing, blankedOutside, DISPLAY_GRID, resample } from '../../lib/curveMath';
import { StickyColors } from '../../lib/curveColors';
import { distortionLevel, type Measurement } from '../../lib/measure/measurement';
import type { KeyRow, Series } from '../graph/Graph.svelte';

export const RTA_ID = 'rta';
/** The range shown, from the loudest line down. Distortion sits 40 dB or more under the sound,
 *  so showing it takes a taller range. */
const RANGE_DB = 50;
const RANGE_WITH_DISTORTION_DB = 80;
const HEADROOM_DB = 5;
const STEP_DB = 5;
const EMPTY_DOMAIN: [number, number] = [-60, 0];
const DISTORTION_DASH = 0.5;
const DISTORTION_OPACITY = 0.6;
const AVERAGE_WIDTH = 3;
const SWEEP_WIDTH = 1.6;

/** `values` on the display grid, blank where they weren't measured. */
function onGrid(frequencies: number[], values: number[]): number[] {
	const kept = frequencies.map((frequency, index) => [frequency, values[index]] as const).filter(([, value]) => Number.isFinite(value));
	if (kept.length < 2) return DISPLAY_GRID.map(() => Number.NaN);
	const keptFrequencies = kept.map(([frequency]) => frequency);
	return blankedOutside(resample(keptFrequencies, kept.map(([, value]) => value)), keptFrequencies);
}

const sticky = new StickyColors();

/** Each measurement's color, kept while it's there. The table uses this too, so its swatches
 *  match the graph. */
export function measurementColors(measurements: Measurement[]): Map<string, string> {
	return sticky.colorsOf(measurements.map((measurement) => measurement.id));
}

export function measureLines(measurements: Measurement[], rta: number[] | null, smoothing: number, showDistortion: boolean) {
	const colors = measurementColors(measurements);
	const series: Series[] = [];
	const keyRows: KeyRow[] = [];
	for (const measurement of measurements) {
		const color = colors.get(measurement.id)!;
		const smoothed = (values: number[]) => applySmoothing(onGrid(measurement.frequencies, values), smoothing);
		series.push({ id: measurement.id, label: measurement.name, color, values: smoothed(measurement.response), hidden: measurement.hidden, width: measurement.averageOf ? AVERAGE_WIDTH : SWEEP_WIDTH });
		keyRows.push({ id: measurement.id, name: measurement.name, color, thick: measurement.averageOf !== null, off: measurement.hidden });
		if (showDistortion && measurement.averageOf === null) {
			series.push({ id: `${measurement.id}-distortion`, label: `${measurement.name} distortion`, color, values: smoothed(distortionLevel(measurement)), dash: DISTORTION_DASH, opacity: DISTORTION_OPACITY, hidden: measurement.hidden });
		}
	}
	if (rta) {
		series.push({ id: RTA_ID, label: 'RTA', color: 'var(--accent)', values: rta });
		keyRows.push({ id: RTA_ID, name: 'RTA', note: 'live', color: 'var(--accent)' });
	}
	return { series, keyRows, domain: domainOf(series, showDistortion ? RANGE_WITH_DISTORTION_DB : RANGE_DB) };
}

function domainOf(series: Series[], range: number): [number, number] {
	let highest = -Infinity;
	for (const line of series) if (!line.hidden && !line.dash) for (const value of line.values) if (Number.isFinite(value) && value > highest) highest = value;
	if (!Number.isFinite(highest)) return EMPTY_DOMAIN;
	const top = Math.ceil((highest + HEADROOM_DB) / STEP_DB) * STEP_DB;
	return [top - range, top];
}
