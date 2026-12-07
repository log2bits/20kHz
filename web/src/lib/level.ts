// How far up a curve sits, for lining curves up at 0 dB. Every graph uses this one.

/** The level a curve is lined up by: its median over log frequency, so half its octaves sit
 *  above 0 dB and half below. A peak or a roll-off only moves it by the share of octaves it
 *  covers, however tall it is. Points with no data are skipped. */
export function medianLevel(values: readonly number[], frequencies: readonly number[]): number {
	const points = values.flatMap((value, index) => (Number.isFinite(value) ? [{ value, octave: Math.log2(frequencies[index]) }] : []));
	if (points.length === 0) return 0;
	if (points.length === 1) return points[0].value;
	const weighted = points.map((point, index) => {
		const below = points[Math.max(0, index - 1)].octave;
		const above = points[Math.min(points.length - 1, index + 1)].octave;
		return { value: point.value, weight: (above - below) / 2 };
	});
	weighted.sort((a, b) => a.value - b.value);
	const half = weighted.reduce((sum, point) => sum + point.weight, 0) / 2;
	let covered = 0;
	for (const point of weighted) {
		covered += point.weight;
		if (covered >= half) return point.value;
	}
	return weighted[weighted.length - 1].value;
}
