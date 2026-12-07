import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averagedOverShifts } from './earShifts.ts';

const POINTS = 101;
const MIDDLE = 50;
const EDGE_FIT_STEPS = 10;
const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
const peak = (width: number) => Array.from({ length: POINTS }, (_, point) => 6 * Math.exp(-0.5 * ((point - MIDDLE) / width) ** 2));

test('a narrow peak comes out lower and wider, with the same area', () => {
	const sharp = peak(2);
	const heard = averagedOverShifts(sharp, Array(POINTS).fill(4), EDGE_FIT_STEPS);
	assert.ok(heard[MIDDLE] < 3, `${heard[MIDDLE]}`);
	assert.ok(heard[MIDDLE + 6] > sharp[MIDDLE + 6]);
	close(heard.reduce((a, b) => a + b), sharp.reduce((a, b) => a + b), 0.05);
});

test('a broad slope barely changes', () => {
	const slope = Array.from({ length: POINTS }, (_, point) => point * 0.05);
	const heard = averagedOverShifts(slope, Array(POINTS).fill(4), EDGE_FIT_STEPS);
	close(heard[MIDDLE], slope[MIDDLE]);
});

test('where ears hardly shift anything, the curve stays as it is', () => {
	const sharp = peak(1);
	assert.deepEqual(averagedOverShifts(sharp, Array(POINTS).fill(0.1), EDGE_FIT_STEPS), sharp);
});

test('a rolloff at the top of the grid keeps falling instead of flattening', () => {
	const rolloff = Array.from({ length: POINTS }, (_, point) => (point > 80 ? -(point - 80) : 0));
	const heard = averagedOverShifts(rolloff, Array(POINTS).fill(6), EDGE_FIT_STEPS);
	// Straight on a straight slope, the average of shifts either way is the value itself.
	close(heard[POINTS - 1], rolloff[POINTS - 1]);
	close(heard[0], 0);
});
