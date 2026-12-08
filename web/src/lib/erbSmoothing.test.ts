import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erbNumber, erbSmoothed } from './erbSmoothing.ts';

const POINTS = 480;
const GRID = Array.from({ length: POINTS }, (_, index) => 20 * 1000 ** (index / (POINTS - 1)));
const nearest = (frequency: number) => GRID.reduce((best, each, index) => (Math.abs(Math.log(each / frequency)) < Math.abs(Math.log(GRID[best] / frequency)) ? index : best), 0);
const notchAt = (frequency: number) => GRID.map((each) => -6 * Math.exp(-0.5 * (Math.log2(each / frequency) / 0.03) ** 2));

test('matches Glasberg and Moore at 1 kHz', () => {
	assert.ok(Math.abs(erbNumber(1000) - 15.62) < 0.01);
});

test('a flat curve stays flat', () => {
	for (const value of erbSmoothed(GRID.map(() => 3), GRID)) assert.ok(Math.abs(value - 3) < 1e-9);
});

test('the same narrow notch blurs more in the bass than in the treble', () => {
	const bass = erbSmoothed(notchAt(50), GRID)[nearest(50)];
	const treble = erbSmoothed(notchAt(5000), GRID)[nearest(5000)];
	assert.ok(bass > -1, `${bass}`);
	assert.ok(treble < bass, `${treble} vs ${bass}`);
});

test('empty points stay empty and are left out', () => {
	const values = GRID.map((_, index) => (index === 10 ? NaN : 0));
	const smoothed = erbSmoothed(values, GRID);
	assert.ok(Number.isNaN(smoothed[10]));
	assert.ok(Math.abs(smoothed[11]) < 1e-9);
});
