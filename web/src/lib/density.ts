// How densely a group of curves passes through each level at each frequency, for drawing them
// as a haze. Where curves bunch up it's bright, so a brand with two common sounds shows two
// bright paths with a dim gap between, rather than one blur in the middle.

/** Brightness from 0 to 255 per cell, a row per level from the top down and a column per
 *  frequency of the curves, covering `highDb` to `lowDb`. */
export interface Density {
	values: Uint8Array;
	columns: number;
	rows: number;
	highDb: number;
	lowDb: number;
}

/** Each curve is spread over a Gaussian this wide, so a few curves still read as a haze. */
const BANDWIDTH_DB = 1.2;
/** The Gaussian is cut off this many widths out, where it's under a ten thousandth of its
 *  peak. Any sooner and the sRGB curve lifts the cutoff into a visible edge. */
const KERNEL_REACH = 5;
/** Density is blurred across frequency by a Gaussian this many display points wide, about a
 *  sixteenth of an octave, so treble that every curve wiggles through differently doesn't
 *  break into streaks. */
const FREQUENCY_BLUR_POINTS = 3;
const ROW_DB = 0.1;
const MAX_ROWS = 2048;
/** 0 scales every column by the densest point anywhere, so where curves disagree it fades
 *  away. 1 scales each column by its own densest point, so it never fades. In between keeps
 *  some of both. */
const COLUMN_NORMALIZATION = 0.5;
const MAX_BYTE = 255;

/** The sRGB transfer curve, from light given off to the value sent to the screen. */
const SRGB_LINEAR_LIMIT = 0.0031308;
const SRGB_LINEAR_SLOPE = 12.92;
const SRGB_GAMMA = 2.4;
const SRGB_OFFSET = 0.055;

/** Density is taken as light, so where curves overlap they add up the way light does. It's
 *  turned into a screen value before rounding to a byte, so the byte steps stay even on screen
 *  and the dither hides them. */
function displayedBrightness(density: number): number {
	if (density <= SRGB_LINEAR_LIMIT) return SRGB_LINEAR_SLOPE * density;
	return (1 + SRGB_OFFSET) * density ** (1 / SRGB_GAMMA) - SRGB_OFFSET;
}

export function densityOf(curves: number[][]): Density {
	const columns = curves[0].length;
	const finite = curves.flat().filter(Number.isFinite);
	const reach = BANDWIDTH_DB * KERNEL_REACH;
	const highDb = Math.max(...finite) + reach;
	const lowDb = Math.min(...finite) - reach;
	const rows = Math.min(MAX_ROWS, Math.ceil((highDb - lowDb) / ROW_DB));
	const rowDb = (highDb - lowDb) / rows;
	const raw = new Float32Array(columns * rows);
	const reachRows = Math.ceil(reach / rowDb);
	for (let column = 0; column < columns; column++) {
		for (const curve of curves) {
			const value = curve[column];
			if (!Number.isFinite(value)) continue;
			const center = (highDb - value) / rowDb;
			const first = Math.max(0, Math.floor(center - reachRows));
			const last = Math.min(rows - 1, Math.ceil(center + reachRows));
			for (let row = first; row <= last; row++) {
				const away = ((row + 0.5 - center) * rowDb) / BANDWIDTH_DB;
				raw[row * columns + column] += Math.exp(-0.5 * away * away);
			}
		}
	}
	blurAcrossFrequency(raw, columns, rows);
	const columnPeaks = Array.from({ length: columns }, (_, column) => {
		let peak = 0;
		for (let row = 0; row < rows; row++) peak = Math.max(peak, raw[row * columns + column]);
		return peak;
	});
	const peak = Math.max(...columnPeaks);
	const values = new Uint8Array(columns * rows);
	for (let column = 0; column < columns; column++) {
		const scale = columnPeaks[column] ** COLUMN_NORMALIZATION * peak ** (1 - COLUMN_NORMALIZATION);
		if (scale <= 0) continue;
		for (let row = 0; row < rows; row++) values[row * columns + column] = Math.round(displayedBrightness(Math.min(1, raw[row * columns + column] / scale)) * MAX_BYTE);
	}
	return { values, columns, rows, highDb, lowDb };
}

function blurAcrossFrequency(raw: Float32Array, columns: number, rows: number): void {
	const reach = Math.ceil(FREQUENCY_BLUR_POINTS * KERNEL_REACH);
	const weights = Array.from({ length: reach * 2 + 1 }, (_, index) => Math.exp(-0.5 * ((index - reach) / FREQUENCY_BLUR_POINTS) ** 2));
	const row = new Float32Array(columns);
	for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
		const start = rowIndex * columns;
		row.set(raw.subarray(start, start + columns));
		for (let column = 0; column < columns; column++) {
			let total = 0;
			let weightTotal = 0;
			for (let offset = -reach; offset <= reach; offset++) {
				const neighbor = column + offset;
				if (neighbor < 0 || neighbor >= columns) continue;
				total += row[neighbor] * weights[offset + reach];
				weightTotal += weights[offset + reach];
			}
			raw[start + column] = total / weightTotal;
		}
	}
}
