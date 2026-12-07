import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preferenceScore } from './preferenceScore.ts';

const FREQUENCIES = Array.from({ length: 300 }, (_, index) => 20 * 1000 ** (index / 299));
const UPPER = FREQUENCIES.map((frequency) => 3 + Math.log2(frequency / 1000));
const LOWER = UPPER.map((value) => value - 4);
const MIDDLE = UPPER.map((value) => value - 2);

test('the exact middle scores 100 at any volume', () => {
	assert.equal(preferenceScore(MIDDLE, UPPER, LOWER, FREQUENCIES, 'over_ear'), 100);
	assert.equal(preferenceScore(MIDDLE.map((value) => value + 7), UPPER, LOWER, FREQUENCIES, 'over_ear'), 100);
});

test('a curve inside the bounds but well off the middle scores less than the middle', () => {
	const tilted = MIDDLE.map((value, index) => value + 1.8 * Math.sin(index / 20));
	const score = preferenceScore(tilted, UPPER, LOWER, FREQUENCIES, 'over_ear')!;
	assert.ok(score < 100 && score > 50, `${score}`);
});

test('running along an edge scores lower than staying near the middle', () => {
	const nearMiddle = MIDDLE.map((value, index) => value + 0.5 * Math.sin(index / 20));
	const onEdges = MIDDLE.map((value, index) => value + 2 * Math.sign(Math.sin(index / 20)));
	assert.ok(preferenceScore(onEdges, UPPER, LOWER, FREQUENCIES, 'over_ear')! < preferenceScore(nearMiddle, UPPER, LOWER, FREQUENCIES, 'over_ear')!);
});

test('each kind has its own 100, so the same curve scores lower as an in-ear', () => {
	const offMiddle = MIDDLE.map((value, index) => value + 0.9 * Math.sin(index / 20));
	assert.ok(preferenceScore(offMiddle, UPPER, LOWER, FREQUENCIES, 'iem')! < preferenceScore(offMiddle, UPPER, LOWER, FREQUENCIES, 'over_ear')!);
});

test('far outside scores 0, and no shared data scores nothing', () => {
	const wild = MIDDLE.map((value, index) => value + (index % 2 ? 20 : -20));
	assert.equal(preferenceScore(wild, UPPER, LOWER, FREQUENCIES, 'over_ear'), 0);
	assert.equal(preferenceScore(MIDDLE.map(() => NaN), UPPER, LOWER, FREQUENCIES, 'over_ear'), null);
});
