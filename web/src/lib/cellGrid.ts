// Curves counted into square cells on screen: each cell is as bright as how many curves pass
// through it, with no blur, like a histogram laid over the graph.

import { brightnessOf, type HazeImage } from './density.ts';

/** `curves` are y positions in pixels at each of `xs`, which run left to right. Cells start at
 *  the plot's top left corner and are `cellSize` pixels square. */
export function cellGridOf(curves: number[][], xs: number[], width: number, height: number, cellSize: number): HazeImage {
	const columns = Math.ceil(width / cellSize);
	const rows = Math.ceil(height / cellSize);
	const counts = new Float32Array(columns * rows);
	// The last curve to mark each cell, so a curve counts once per cell however it winds.
	const markedBy = new Int32Array(columns * rows).fill(-1);
	const mark = (curve: number, column: number, fromY: number, toY: number) => {
		if (column < 0 || column >= columns) return;
		const firstRow = Math.max(0, Math.floor(Math.min(fromY, toY) / cellSize));
		const lastRow = Math.min(rows - 1, Math.floor(Math.max(fromY, toY) / cellSize));
		for (let row = firstRow; row <= lastRow; row++) {
			const cell = row * columns + column;
			if (markedBy[cell] === curve) continue;
			markedBy[cell] = curve;
			counts[cell] += 1;
		}
	};
	curves.forEach((ys, curve) => {
		for (let point = 0; point + 1 < xs.length; point++) {
			const [x0, x1, y0, y1] = [xs[point], xs[point + 1], ys[point], ys[point + 1]];
			if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
			const yAt = (x: number) => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
			// Each column the segment crosses gets the part of it inside that column.
			for (let column = Math.floor(x0 / cellSize); column <= Math.floor(x1 / cellSize); column++) {
				const from = Math.max(x0, column * cellSize);
				const to = Math.min(x1, (column + 1) * cellSize);
				mark(curve, column, yAt(from), yAt(to));
			}
		}
	});
	return { values: brightnessOf(counts, columns, rows), columns, rows };
}
