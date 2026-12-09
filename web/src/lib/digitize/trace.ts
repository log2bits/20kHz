// Reading a curve off a picture of a graph. Two marks on each axis, at known values, map pixels
// to frequency (on a log scale) and level. The line is found by its color: in each column of
// pixels, the run of pixels closest to it, and its middle is the line there. Columns where
// nothing is close enough are gaps, which can be drawn over by hand or filled in.

export interface AxisMark {
	/** Where on the image, in its own pixels: x for frequency, y for level. */
	pixel: number;
	value: number;
}

export interface Axes {
	frequency: [AxisMark, AxisMark];
	level: [AxisMark, AxisMark];
}

export interface Color {
	red: number;
	green: number;
	blue: number;
}

/** How far a pixel's color may be from the line's, as a distance in RGB from 0 to 441. */
export const TOLERANCES = { tight: 40, normal: 80, loose: 130 } as const;
export type Tolerance = keyof typeof TOLERANCES;

/** Runs this many pixels apart are one run, so antialiasing doesn't split a line. */
const RUN_GAP_PIXELS = 2;
/** A traced piece narrower than this, on its own, is a bit of a label or tick in the line's
 *  color, not the line. */
const SHORTEST_PIECE_COLUMNS = 4;

export function frequencyAt(axes: Axes, x: number): number {
	const [first, second] = axes.frequency;
	const share = (x - first.pixel) / (second.pixel - first.pixel);
	return first.value * (second.value / first.value) ** share;
}

export function xOfFrequency(axes: Axes, frequency: number): number {
	const [first, second] = axes.frequency;
	return first.pixel + ((second.pixel - first.pixel) * Math.log(frequency / first.value)) / Math.log(second.value / first.value);
}

export function levelAt(axes: Axes, y: number): number {
	const [first, second] = axes.level;
	return first.value + ((y - first.pixel) * (second.value - first.value)) / (second.pixel - first.pixel);
}

export function yOfLevel(axes: Axes, level: number): number {
	const [first, second] = axes.level;
	return first.pixel + ((level - first.value) * (second.pixel - first.pixel)) / (second.value - first.value);
}

/** Whether both axes have two marks at different pixels and values, frequencies above 0. */
export function axesUsable(axes: Axes): boolean {
	const [lowFrequency, highFrequency] = axes.frequency;
	const [firstLevel, secondLevel] = axes.level;
	return (
		lowFrequency.value > 0 &&
		highFrequency.value > 0 &&
		lowFrequency.value !== highFrequency.value &&
		lowFrequency.pixel !== highFrequency.pixel &&
		firstLevel.value !== secondLevel.value &&
		firstLevel.pixel !== secondLevel.pixel
	);
}

export function colorAt(image: ImageData, x: number, y: number): Color {
	const offset = 4 * (Math.round(y) * image.width + Math.round(x));
	return { red: image.data[offset], green: image.data[offset + 1], blue: image.data[offset + 2] };
}

function distance(image: ImageData, offset: number, color: Color): number {
	return Math.hypot(image.data[offset] - color.red, image.data[offset + 1] - color.green, image.data[offset + 2] - color.blue);
}

/** The line's y in each column of the image, or null where no pixel is close enough to `color`.
 *  Where a column has more than one run of close pixels, like where the line crosses a label,
 *  the run nearest the line in the column before wins. */
export function traceColumns(image: ImageData, color: Color, tolerance: number): (number | null)[] {
	const columns: (number | null)[] = [];
	let previous: number | null = null;
	for (let x = 0; x < image.width; x++) {
		const runs: { from: number; to: number; closest: number }[] = [];
		for (let y = 0; y < image.height; y++) {
			const away = distance(image, 4 * (y * image.width + x), color);
			if (away > tolerance) continue;
			const last = runs.at(-1);
			if (last && y - last.to <= RUN_GAP_PIXELS) {
				last.to = y;
				last.closest = Math.min(last.closest, away);
			} else runs.push({ from: y, to: y, closest: away });
		}
		if (runs.length === 0) {
			columns.push(null);
			continue;
		}
		const middle = (run: { from: number; to: number }) => (run.from + run.to) / 2;
		const best = runs.reduce((best, run) => {
			if (previous !== null) return Math.abs(middle(run) - previous) < Math.abs(middle(best) - previous) ? run : best;
			return run.closest < best.closest ? run : best;
		});
		previous = middle(best);
		columns.push(previous);
	}
	return withoutSpecks(columns);
}

function withoutSpecks(columns: (number | null)[]): (number | null)[] {
	const kept = [...columns];
	let start = 0;
	for (let x = 0; x <= kept.length; x++) {
		const traced = x < kept.length && kept[x] !== null;
		if (traced) continue;
		if (x - start < SHORTEST_PIECE_COLUMNS) kept.fill(null, start, x);
		start = x + 1;
	}
	return kept;
}

/** The frequencies from `columns` that have a y, as a curve, keeping each column inside the
 *  marked frequency range's span. Gaps between them are left to the caller, which interpolates. */
export function columnsToCurve(columns: (number | null)[], axes: Axes): { frequencies: number[]; values: number[] } {
	const frequencies: number[] = [];
	const values: number[] = [];
	columns.forEach((y, x) => {
		if (y === null) return;
		frequencies.push(frequencyAt(axes, x));
		values.push(levelAt(axes, y));
	});
	return { frequencies, values };
}

/** The columns' gaps inside the traced span, as [first, last] column pairs, for showing. */
export function gapsOf(columns: (number | null)[]): [number, number][] {
	const first = columns.findIndex((y) => y !== null);
	let last = columns.length - 1;
	while (last >= 0 && columns[last] === null) last--;
	const gaps: [number, number][] = [];
	let start: number | null = null;
	for (let x = first; x <= last && first >= 0; x++) {
		if (columns[x] === null && start === null) start = x;
		if (columns[x] !== null && start !== null) {
			gaps.push([start, x - 1]);
			start = null;
		}
	}
	return gaps;
}
