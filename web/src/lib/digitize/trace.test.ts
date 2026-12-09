import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axesUsable, columnsToCurve, frequencyAt, gapsOf, levelAt, traceColumns, xOfFrequency, type Axes } from './trace.ts';

const AXES: Axes = {
	frequency: [
		{ pixel: 0, value: 100 },
		{ pixel: 200, value: 10000 },
	],
	level: [
		{ pixel: 0, value: 10 },
		{ pixel: 100, value: -10 },
	],
};

/** A white image with a red line at row `rowOf(x)`, and a red label at the top right. */
function picture(width: number, height: number, rowOf: (x: number) => number | null): ImageData {
	const data = new Uint8ClampedArray(width * height * 4).fill(255);
	const paint = (x: number, y: number) => {
		const offset = 4 * (y * width + x);
		data[offset + 1] = 0;
		data[offset + 2] = 0;
	};
	for (let x = 0; x < width; x++) {
		const row = rowOf(x);
		if (row !== null) for (const y of [row - 1, row, row + 1]) paint(x, y);
		if (x > width - 6) paint(x, 2);
		// A speck of the line's color, like a bit of a tick label.
		if (x === 1) paint(x, height - 3);
	}
	return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

test('the axes map pixels to log frequency and level, both ways', () => {
	assert.ok(Math.abs(frequencyAt(AXES, 100) - 1000) < 1e-9);
	assert.ok(Math.abs(xOfFrequency(AXES, 1000) - 100) < 1e-9);
	assert.equal(levelAt(AXES, 50), 0);
	assert.ok(axesUsable(AXES));
	assert.ok(!axesUsable({ ...AXES, level: [AXES.level[0], { pixel: 0, value: 5 }] }));
});

test('a line is traced through its middle, following it past a label of its color', () => {
	const image = picture(40, 60, (x) => 30 + Math.round(x / 4));
	const columns = traceColumns(image, { red: 255, green: 0, blue: 0 }, 80);
	assert.equal(columns[0], 30);
	assert.equal(columns[39], 40, 'the line, not the label at the top');
});

test('columns with no line are gaps, and the curve skips them', () => {
	const image = picture(30, 40, (x) => (x < 3 || (x >= 10 && x < 14) ? null : 20));
	const columns = traceColumns(image, { red: 255, green: 0, blue: 0 }, 80);
	assert.deepEqual(gapsOf(columns), [[10, 13]]);
	assert.equal(columns[1], null, 'a speck on its own is not the line');
	assert.equal(columnsToCurve(columns, AXES).frequencies.length, 23);
});
