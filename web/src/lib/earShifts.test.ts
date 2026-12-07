import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averagedOverShifts } from './earShifts.ts';

const POINTS = 101;
const MIDDLE = 50;
const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
const peak = (width: number) => Array.from({ length: POINTS }, (_, point) => 6 * Math.exp(-0.5 * ((point - MIDDLE) / width) ** 2));

test('a narrow peak comes out lower and wider, with the same area', () => {
	const sharp = peak(2);
	const heard = averagedOverShifts(sharp, Array(POINTS).fill(4));
	assert.ok(heard[MIDDLE] < 3, `${heard[MIDDLE]}`);
	assert.ok(heard[MIDDLE + 6] > sharp[MIDDLE + 6]);
	close(heard.reduce((a, b) => a + b), sharp.reduce((a, b) => a + b), 0.05);
});

test('a broad slope barely changes', () => {
	const slope = Array.from({ length: POINTS }, (_, point) => point * 0.05);
	const heard = averagedOverShifts(slope, Array(POINTS).fill(4));
	close(heard[MIDDLE], slope[MIDDLE]);
});

test('where ears hardly shift anything, the curve stays as it is', () => {
	const sharp = peak(1);
	assert.deepEqual(averagedOverShifts(sharp, Array(POINTS).fill(0.1)), sharp);
});
