// How far up a curve sits, for lining curves up at 0 dB. Every graph uses this one.

/** Each grid's points in octaves, kept, since averages level hundreds of curves on one grid. */
const octavesOfGrid = new WeakMap<readonly number[], Float64Array>();
const evenGrids = new WeakMap<readonly number[], boolean>();
/** Steps this close count as the same, which float rounding on a log grid stays well inside. */
const EVEN_STEP_TOLERANCE = 1e-9;

function octavesOf(frequencies: readonly number[]): Float64Array {
	let octaves = octavesOfGrid.get(frequencies);
	if (!octaves) {
		octaves = Float64Array.from(frequencies, Math.log2);
		octavesOfGrid.set(frequencies, octaves);
	}
	return octaves;
}

/** True when every point is the same number of octaves from the next, like the display grid's. */
function isEven(frequencies: readonly number[]): boolean {
	let even = evenGrids.get(frequencies);
	if (even === undefined) {
		const octaves = octavesOf(frequencies);
		const step = octaves[1] - octaves[0];
		even = octaves.every((octave, index) => index === 0 || Math.abs(octave - octaves[index - 1] - step) < EVEN_STEP_TOLERANCE);
		evenGrids.set(frequencies, even);
	}
	return even;
}

/** The median for a full curve on an even grid, where every point weighs the same but the two
 *  ends, which weigh half. A plain numeric sort then does, which is many times faster. Ties
 *  give the same value in any order, so where the ends land among them doesn't matter. */
function evenMedian(values: readonly number[]): number {
	const sorted = Float64Array.from(values).sort();
	const half = (values.length - 1) / 2;
	let lowEnd = values[0];
	let highEnd = values[values.length - 1];
	let covered = 0;
	for (const value of sorted) {
		if (value === lowEnd) {
			covered += 0.5;
			lowEnd = NaN;
		} else if (value === highEnd) {
			covered += 0.5;
			highEnd = NaN;
		} else covered += 1;
		if (covered >= half) return value;
	}
	return sorted[sorted.length - 1];
}

/** The level a curve is lined up by: its median over log frequency, so half its octaves sit
 *  above 0 dB and half below. A peak or a roll-off only moves it by the share of octaves it
 *  covers, however tall it is. Points with no data are skipped. */
export function medianLevel(values: readonly number[], frequencies: readonly number[]): number {
	if (values.length > 2 && values.every(Number.isFinite) && isEven(frequencies)) return evenMedian(values);
	const octaves = octavesOf(frequencies);
	const kept: number[] = [];
	for (let index = 0; index < values.length; index++) if (Number.isFinite(values[index])) kept.push(index);
	if (kept.length === 0) return 0;
	if (kept.length === 1) return values[kept[0]];
	// Each point counts for half the octaves to its neighbors.
	const last = kept.length - 1;
	const weights = kept.map((_, position) => (octaves[kept[Math.min(last, position + 1)]] - octaves[kept[Math.max(0, position - 1)]]) / 2);
	// Lowest value first. Sorting is stable, so ties stay in frequency order.
	const order = kept.map((_, position) => position).sort((a, b) => values[kept[a]] - values[kept[b]]);
	const half = weights.reduce((sum, weight) => sum + weight, 0) / 2;
	let covered = 0;
	for (const position of order) {
		covered += weights[position];
		if (covered >= half) return values[kept[position]];
	}
	return values[kept[order[last]]];
}
