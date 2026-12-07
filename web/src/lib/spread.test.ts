import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spreadOf } from './spread.ts';

const curves = [[0, 10], [1, 20], [2, 30], [3, 40], [4, 50]];

test('the whole spread runs from the lowest curve to the highest', () => {
	assert.deepEqual(spreadOf(curves, 1), { lower: [0, 10], upper: [4, 50] });
});

test('a narrower spread leaves out the curves at each end', () => {
	assert.deepEqual(spreadOf(curves, 0.5), { lower: [1, 20], upper: [3, 40] });
});

test('between curves the edge is interpolated', () => {
	const { lower, upper } = spreadOf([[0], [10]], 0.8);
	assert.deepEqual([lower[0], upper[0]].map((value) => Math.round(value * 10) / 10), [1, 9]);
});
