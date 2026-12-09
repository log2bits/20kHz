import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceFromMiddle, levelsAgainstMiddle, percentileAmong } from './soundPercentile.ts';

const FREQUENCIES = Array.from({ length: 300 }, (_, index) => 20 * 1000 ** (index / 299));
const UPPER = FREQUENCIES.map((frequency) => 3 + Math.log2(frequency / 1000));
const LOWER = UPPER.map((value) => value - 4);
const MIDDLE = UPPER.map((value) => value - 2);
/** Ten products' distances, at percentiles 0, 10, 20 and so on. */
const CUTOFFS = Array.from({ length: 11 }, (_, index) => 0.5 + index / 10);

function distance(values: number[]): number {
	return distanceFromMiddle(values, UPPER, LOWER, FREQUENCIES)!;
}

test('the exact middle is no distance away at any volume', () => {
	assert.ok(distance(MIDDLE) < 1e-9);
	assert.ok(distance(MIDDLE.map((value) => value + 7)) < 1e-9);
});

test('running along an edge is farther than staying near the middle', () => {
	// Whole periods, so the curve sits as much above the middle as below it.
	const nearMiddle = MIDDLE.map((value, index) => value + 0.5 * Math.sin((2 * Math.PI * (index + 0.5)) / 50));
	const onEdges = MIDDLE.map((value, index) => value + 2 * Math.sign(Math.sin((2 * Math.PI * (index + 0.5)) / 50)));
	assert.ok(distance(nearMiddle) < distance(onEdges));
	// A miss of one half-width costs ln 1.5.
	assert.ok(Math.abs(distance(onEdges) - Math.log(1.5)) < 0.01);
});

test('a region already far outside loses less for going twice as far than it did getting there', () => {
	const offBy = (lift: number) => MIDDLE.map((value, index) => value + (FREQUENCIES[index] < 60 ? lift : 0));
	const gettingThere = distance(offBy(8)) - distance(offBy(0));
	const twiceAsFar = distance(offBy(16)) - distance(offBy(8));
	assert.ok(twiceAsFar > 0);
	assert.ok(twiceAsFar < gettingThere, `getting there ${gettingThere}, twice as far ${twiceAsFar}`);
});

test('no shared data has no distance', () => {
	assert.equal(distanceFromMiddle(MIDDLE.map(() => NaN), UPPER, LOWER, FREQUENCIES), null);
});

test('a percentile is the share of products farther away', () => {
	assert.equal(percentileAmong(1.0, CUTOFFS), 50);
	assert.equal(percentileAmong(1.04, CUTOFFS), 46);
	assert.equal(percentileAmong(0.7, CUTOFFS), 80);
});

test('closer than every product tops out at 99, and farther than all is 0', () => {
	assert.equal(percentileAmong(0, CUTOFFS), 99);
	assert.equal(percentileAmong(0.5, CUTOFFS), 99);
	assert.equal(percentileAmong(1.5, CUTOFFS), 0);
	assert.equal(percentileAmong(9, CUTOFFS), 0);
});

test('a curve with lifted bass reads above the middle in the bass, and the rest stays level', () => {
	const bassy = MIDDLE.map((value, index) => value + (FREQUENCIES[index] < 200 ? 6 : 0));
	const [bass, treble] = levelsAgainstMiddle(bassy, UPPER, LOWER, FREQUENCIES, [[20, 200], [2000, 16000]]);
	assert.ok(bass! > 5, `bass ${bass}`);
	// The far-off bass still pulls the volume a little.
	assert.ok(Math.abs(treble!) < 1, `treble ${treble}`);
});

test('the middle itself sits level everywhere', () => {
	for (const level of levelsAgainstMiddle(MIDDLE, UPPER, LOWER, FREQUENCIES, [[20, 250], [250, 2000], [2000, 16000]])) assert.ok(Math.abs(level!) < 1e-9);
});
