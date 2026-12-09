import assert from 'node:assert/strict';
import { test } from 'node:test';
import { robustAverageOf } from './robustAverage.ts';

const HALF_WIDTHS = [2, 2, 2];

test('curves that agree average the plain way', () => {
	const average = robustAverageOf([[0, 1, 2], [2, 3, 4]], HALF_WIDTHS);
	average.forEach((value, index) => assert.ok(Math.abs(value - [1, 2, 3][index]) < 1e-9));
});

test('one curve far off at one point barely moves the average there, and counts fully elsewhere', () => {
	const curves = [[0, 0, 0], [0, 2, 0], [0, 0, 0], [-30, 2, 0]];
	const [low, middle] = robustAverageOf(curves, HALF_WIDTHS);
	assert.ok(low > -1, `low ${low}, the plain average is -7.5`);
	assert.ok(Math.abs(middle - 1) < 1e-9, `middle ${middle}`);
});

test('without a half-width the average is plain', () => {
	const [value] = robustAverageOf([[0], [0], [-30]], [Number.NaN]);
	assert.equal(value, -10);
});
