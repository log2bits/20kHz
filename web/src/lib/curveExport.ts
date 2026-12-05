// A curve as drawn, as a plain frequency and dB table that EQ Studio, squig.link and most
// other tools can read back.

import { DISPLAY_GRID } from './curveMath';
import type { DrawnItem } from './library.svelte';

const FREQUENCY_DECIMALS = 2;
const LEVEL_DECIMALS = 3;

export function curveText(name: string, drawn: DrawnItem): string {
	const bounds = drawn.upper && drawn.lower;
	const header = bounds ? 'Frequency (Hz)\tUpper (dB)\tLower (dB)' : 'Frequency (Hz)\tLevel (dB)';
	const rows = DISPLAY_GRID.map((frequency, index) => {
		const columns = bounds ? [drawn.upper![index], drawn.lower![index]] : [drawn.values[index]];
		if (!columns.every(Number.isFinite)) return null;
		return [frequency.toFixed(FREQUENCY_DECIMALS), ...columns.map((value) => value.toFixed(LEVEL_DECIMALS))].join('\t');
	});
	return [`* ${name}, exported from EQ Studio`, header, ...rows.filter((row) => row !== null)].join('\n') + '\n';
}
