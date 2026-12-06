// How solid an error shade is at each level around a curve. At each point it's fully solid
// where the truth is most likely and fades to `edgeSolidity` at the bounds, following the real
// density in between. Outside the bounds it's clear.

import type { DensityTable, ErrorBounds } from './errorDistribution';

const shades = new WeakMap<ErrorBounds, Map<number, DensityTable>>();

/** `table` turned into solidity between `bounds`, worked out once per bounds and edge. */
export function errorShade(table: DensityTable, bounds: ErrorBounds, edgeSolidity: number): DensityTable {
	const byEdge = shades.get(bounds) ?? new Map<number, DensityTable>();
	shades.set(bounds, byEdge);
	const found = byEdge.get(edgeSolidity);
	if (found) return found;
	const solidity = new Float32Array(table.density.length);
	for (let point = 0; point < table.points; point++) {
		const column = table.density.subarray(point * table.bins, (point + 1) * table.bins);
		solidity.set(shadeOfColumn(table, column, bounds.lower[point], bounds.upper[point], edgeSolidity), point * table.bins);
	}
	const shade = { ...table, density: solidity };
	byEdge.set(edgeSolidity, shade);
	return shade;
}

function shadeOfColumn(table: DensityTable, column: Float32Array, lowerDb: number, upperDb: number, edgeSolidity: number): Float32Array {
	const binDb = (table.toDb - table.fromDb) / (table.bins - 1);
	const binOf = (db: number) => (db - table.fromDb) / binDb;
	const densityAt = (db: number) => {
		const bin = Math.max(0, Math.min(table.bins - 1, binOf(db)));
		const below = Math.floor(bin);
		const above = Math.min(table.bins - 1, below + 1);
		return column[below] + (column[above] - column[below]) * (bin - below);
	};
	let peakBin = 0;
	column.forEach((density, bin) => {
		if (density > column[peakBin]) peakBin = bin;
	});
	const peak = column[peakBin];
	const edgeBelow = densityAt(lowerDb);
	const edgeAbove = densityAt(upperDb);
	const [fromBin, toBin] = [binOf(lowerDb), binOf(upperDb)];
	return column.map((density, bin) => {
		// A bin past the bounds still blends into the edge pixels, so it keeps the edge's solidity.
		if (bin < fromBin - 1 || bin > toBin + 1) return 0;
		const edge = bin < peakBin ? edgeBelow : edgeAbove;
		const towardPeak = peak > edge ? Math.max(0, Math.min(1, (density - edge) / (peak - edge))) : 1;
		return edgeSolidity + (1 - edgeSolidity) * towardPeak;
	});
}
