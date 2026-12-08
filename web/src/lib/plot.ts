// Shared pieces for the log-frequency graphs.

import { scaleLog, scaleLinear } from 'd3-scale';

export const FREQUENCY_RANGE: [number, number] = [20, 20000];
export const FREQUENCY_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
/** A line at every whole step of each decade, 20, 30, 40 up to 20k, so the graph reads as log
 *  paper. The labeled ticks above are drawn stronger. */
export const FREQUENCY_GRID = [10, 100, 1000, 10000]
	.flatMap((decade) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((step) => step * decade))
	.filter((frequency) => frequency >= FREQUENCY_RANGE[0] && frequency <= FREQUENCY_RANGE[1]);
/** The usual names for parts of the range, side by side with no overlap, with a short name
 *  for when the graph is narrow. Ear gain is left out, since it sits on top of the upper mids
 *  and presence. */
export const FREQUENCY_REGIONS = [
	{ name: 'Sub bass', short: 'Sub', from: 20, to: 60 },
	{ name: 'Bass', short: 'Bass', from: 60, to: 250 },
	{ name: 'Low mids', short: 'Low', from: 250, to: 500 },
	{ name: 'Mids', short: 'Mids', from: 500, to: 2000 },
	{ name: 'Upper mids', short: 'Upper', from: 2000, to: 4000 },
	{ name: 'Presence', short: 'Pres', from: 4000, to: 6000 },
	{ name: 'Treble', short: 'Treb', from: 6000, to: 10000 },
	{ name: 'Air', short: 'Air', from: 10000, to: 20000 },
];
/** Theme colors, as CSS variables so they follow dark and light mode. */
export const COLORS = {
	before: 'var(--before)',
	after: 'var(--after)',
	center: 'var(--center)',
	filter: 'var(--text-quiet)',
	eq: 'var(--series-1)',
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
