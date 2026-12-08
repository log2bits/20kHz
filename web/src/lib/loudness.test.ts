import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loudnessChangeDb } from './loudness.ts';

test('no filters and no preamp change nothing', () => {
	assert.equal(loudnessChangeDb([], 0), 0);
});

test('a preamp changes loudness by exactly itself', () => {
	assert.ok(Math.abs(loudnessChangeDb([], -3) + 3) < 1e-9);
});

test('a boost raises loudness, by less than its peak', () => {
	const change = loudnessChangeDb([{ type: 'peak', frequency: 1000, gain: 6, q: 1 }], 0);
	assert.ok(change > 0.5 && change < 6, String(change));
});

test('a boost under 100 Hz and one over 10 kHz both count', () => {
	const bass = loudnessChangeDb([{ type: 'low_shelf', frequency: 80, gain: 6, q: 0.71 }], 0);
	const air = loudnessChangeDb([{ type: 'high_shelf', frequency: 10000, gain: 6, q: 0.71 }], 0);
	assert.ok(bass > 0.3, String(bass));
	assert.ok(air > 1, String(air));
});
