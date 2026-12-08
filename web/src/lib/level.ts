// How far up a curve sits, for lining curves up at 0 dB. Every graph uses this one.

/** Each grid's points in octaves, kept, since averages level hundreds of curves on one grid. */
const octavesOfGrid = new WeakMap<readonly number[], Float64Array>();

function octavesOf(frequencies: readonly number[]): Float64Array {
	let octaves = octavesOfGrid.get(frequencies);
	if (!octaves) {
		octaves = Float64Array.from(frequencies, Math.log2);
		octavesOfGrid.set(frequencies, octaves);
	}
	return octaves;
}

/** The level a curve is lined up by: its median over log frequency, so half its octaves sit
 *  above 0 dB and half below. A peak or a roll-off only moves it by the share of octaves it
 *  covers, however tall it is. Points with no data are skipped. */
export function medianLevel(values: readonly number[], frequencies: readonly number[]): number {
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
