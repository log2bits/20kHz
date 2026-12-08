import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandEdgesOf, bandsFromEdges, fixedFrequenciesOf, parseRange, rangeText } from './rangeText.ts';
import type { Slot, ValueRange } from './types.ts';

const peak = (fc: ValueRange): Slot => ({ type: 'peak', fc, gain: [-6, 6], q: [0.1, 10] });

test('every kind of range reads back as written', () => {
	const ranges: ValueRange[] = [[20, 100], [-6, 6, 0.5], { values: [31.25, 62.5] }];
	for (const range of ranges) assert.deepEqual(parseRange(rangeText(range)), range);
});

test('ranges that cross or have a bad step are turned down', () => {
	for (const text of ['100 to 20', '1 to 2 by 0', '1 to 2 by x', '']) assert.equal(parseRange(text), null);
});

test('band edges show only when the bands touch', () => {
	assert.deepEqual(bandEdgesOf([peak([20, 100]), peak([100, 200])]), [20, 100, 200]);
	assert.equal(bandEdgesOf([peak([20, 100]), peak([150, 200])]), null);
	assert.equal(bandEdgesOf([peak({ values: [31] })]), null);
});

test('bands come from edges going up', () => {
	assert.deepEqual(bandsFromEdges([20, 100, 200]), [[20, 100], [100, 200]]);
	assert.equal(bandsFromEdges([20, 10]), null);
	assert.equal(bandsFromEdges([20]), null);
});

test('fixed frequencies show only when no filter can move', () => {
	assert.deepEqual(fixedFrequenciesOf([peak({ values: [31] }), peak({ values: [62] })]), [31, 62]);
	assert.equal(fixedFrequenciesOf([peak({ values: [31] }), peak([20, 100])]), null);
});
