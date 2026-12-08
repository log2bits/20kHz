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
