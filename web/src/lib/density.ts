// How densely a group of curves passes through each level at each frequency, for drawing them
// as a haze. Where curves bunch up it's bright, so a brand with two common sounds shows two
// bright paths with a dim gap between, rather than one blur in the middle.

/** Brightness from 0 to 255 per cell, a row per cell from the top down. Brightness follows how
 *  many curves pass, so two curves in one place show twice as bright as one. Screen values
 *  already look about even to the eye, so no curve goes on top. */
export interface HazeImage {
	values: Uint8Array;
	columns: number;
	rows: number;
}

/** A haze image with a column per frequency of the curves, covering `highDb` to `lowDb`. */
export interface Density extends HazeImage {
	highDb: number;
	lowDb: number;
}

/** Each curve is spread over a Gaussian this wide, so a few curves still read as a haze. */
const BANDWIDTH_DB = 1.2;
/** The Gaussian is cut off this many widths out, where it's under a ten thousandth of its
 *  peak, so the haze fades out rather than ending on a visible edge. */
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

/** With `clipToRange`, nothing shows above the highest curve or below the lowest at each
 *  frequency, so lines along those can edge it. */
export function densityOf(curves: number[][], clipToRange = false): Density {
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
	if (clipToRange) {
		for (let column = 0; column < columns; column++) {
			const values = curves.map((curve) => curve[column]).filter(Number.isFinite);
			const firstInside = Math.ceil((highDb - Math.max(...values)) / rowDb - 0.5);
			const lastInside = Math.floor((highDb - Math.min(...values)) / rowDb - 0.5);
			for (let row = 0; row < rows; row++) if (row < firstInside || row > lastInside) raw[row * columns + column] = 0;
		}
	}
	return { values: brightnessOf(raw, columns, rows), columns, rows, highDb, lowDb };
}

/** Counts or densities per cell, a row at a time, scaled into bytes. */
export function brightnessOf(raw: Float32Array, columns: number, rows: number): Uint8Array {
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
		for (let row = 0; row < rows; row++) values[row * columns + column] = Math.round(Math.min(1, raw[row * columns + column] / scale) * MAX_BYTE);
	}
	return values;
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
