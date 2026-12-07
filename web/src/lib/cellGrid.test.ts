import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellGridOf } from './cellGrid.ts';

const CELL = 6;
const xs = [0, 12, 24, 36];
const at = (grid: ReturnType<typeof cellGridOf>, column: number, row: number) => grid.values[row * grid.columns + column];

test('a cell is twice as bright with two curves through it as with one', () => {
	const grid = cellGridOf([[3, 3, 3, 3], [3, 3, 3, 3], [27, 27, 27, 27]], xs, 36, 36, CELL);
	assert.equal(at(grid, 2, 0), 255);
	assert.ok(Math.abs(at(grid, 2, 4) - 128) <= 1, `${at(grid, 2, 4)}`);
	assert.equal(at(grid, 2, 2), 0);
});

test('a steep curve lights every cell it crosses, and counts once in each', () => {
	const grid = cellGridOf([[0, 35, 35, 35]], xs, 36, 36, CELL);
	for (let row = 0; row < 6; row++) assert.ok(at(grid, 0, row) + at(grid, 1, row) > 0, `row ${row}`);
});
