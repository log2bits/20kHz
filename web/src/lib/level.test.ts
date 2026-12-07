import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medianLevel } from './level.ts';

const FREQUENCIES = Array.from({ length: 300 }, (_, index) => 20 * 1000 ** (index / 299));
const OCTAVES = Math.log2(1000);

test('a flat curve levels at its own value', () => {
	assert.equal(medianLevel(FREQUENCIES.map(() => 3), FREQUENCIES), 3);
});

test('a tall peak moves the level no more than a short one', () => {
	const peak = (gain: number) => FREQUENCIES.map((frequency) => (Math.abs(Math.log2(frequency / 3000)) < 0.5 ? gain : 0));
	assert.equal(medianLevel(peak(6), FREQUENCIES), medianLevel(peak(30), FREQUENCIES));
});

test('half the octaves sit above the level and half below', () => {
	const tilt = FREQUENCIES.map((frequency) => Math.log2(frequency / 20) - OCTAVES / 2);
	assert.ok(Math.abs(medianLevel(tilt, FREQUENCIES)) < 0.05);
});

test('points with no data are skipped, and no data levels at 0', () => {
	const halfMissing = FREQUENCIES.map((frequency) => (frequency < 1000 ? NaN : 4));
	assert.equal(medianLevel(halfMissing, FREQUENCIES), 4);
	assert.equal(medianLevel(FREQUENCIES.map(() => NaN), FREQUENCIES), 0);
});
