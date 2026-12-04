// Shared pieces for the log-frequency graphs.

import { scaleLog, scaleLinear } from 'd3-scale';

export const FREQUENCY_RANGE: [number, number] = [20, 20000];
export const FREQUENCY_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
/** The usual names for parts of the range, drawn under the main graph. */
export const FREQUENCY_REGIONS = [
	{ name: 'Sub bass', from: 20, to: 60, color: 'var(--region-1)' },
	{ name: 'Bass', from: 60, to: 250, color: 'var(--region-2)' },
	{ name: 'Low mids', from: 250, to: 500, color: 'var(--region-3)' },
	{ name: 'Mids', from: 500, to: 2000, color: 'var(--region-4)' },
	{ name: 'Upper mids', from: 2000, to: 4000, color: 'var(--region-5)' },
	{ name: 'Presence', from: 4000, to: 6000, color: 'var(--region-6)' },
	{ name: 'Treble', from: 6000, to: 20000, color: 'var(--region-7)' },
];

/** The color of the region a frequency falls in, so a filter matches its band name. */
export function regionColor(hz: number): string {
	const region = FREQUENCY_REGIONS.find((candidate) => hz < candidate.to) ?? FREQUENCY_REGIONS[FREQUENCY_REGIONS.length - 1];
	return region.color;
}
/** Theme colors, as CSS variables so they follow dark and light mode. */
export const SERIES_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];
export const COLORS = {
	before: 'var(--before)',
	after: 'var(--after)',
	center: 'var(--center)',
	filter: 'var(--muted)',
	locked: 'var(--locked)',
};

export function formatFrequency(hz: number): string {
	if (hz >= 1000) {
		const khz = hz / 1000;
		return `${Number.isInteger(khz) ? khz : khz.toFixed(khz < 10 ? 1 : 0)}k`;
	}
	return `${Math.round(hz)}`;
}

export function frequencyScale(width: number) {
	return scaleLog().domain(FREQUENCY_RANGE).range([0, width]).clamp(true);
}

export function levelScale(domain: [number, number], height: number) {
	return scaleLinear().domain(domain).range([height, 0]);
}

/** Index of the grid point nearest `frequency` on a log axis. */
export function nearestIndex(frequencies: number[], frequency: number): number {
	let low = 0;
	let high = frequencies.length - 1;
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if (frequencies[middle] < frequency) low = middle;
		else high = middle;
	}
	return Math.abs(Math.log(frequencies[low] / frequency)) < Math.abs(Math.log(frequencies[high] / frequency)) ? low : high;
}

/** A y range that covers every value, padded and rounded out to `step`. */
export function niceDomain(arrays: number[][], step: number, padding: number): [number, number] {
	let low = Infinity;
	let high = -Infinity;
	for (const values of arrays) {
		for (const value of values) {
			if (value < low) low = value;
			if (value > high) high = value;
		}
	}
	if (!Number.isFinite(low)) return [-step, step];
	return [Math.floor((low - padding) / step) * step, Math.ceil((high + padding) / step) * step];
}
