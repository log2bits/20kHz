import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loudnessOf } from './loudness.ts';

const FREQUENCIES = Array.from({ length: 300 }, (_, index) => 20 * 1000 ** (index / 299));
const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
const bumpAt = (hz: number, gain: number) => FREQUENCIES.map((frequency) => gain * Math.exp(-0.5 * (Math.log2(frequency / hz) / 0.3) ** 2));

test('a flat curve is 0, and raising it raises its loudness by as much', () => {
	close(loudnessOf(FREQUENCIES.map(() => 0), FREQUENCIES), 0);
	close(loudnessOf(FREQUENCIES.map(() => 3), FREQUENCIES), 3);
});

test('a bump in the upper mids counts for more than the same bump in the deep bass', () => {
	assert.ok(loudnessOf(bumpAt(3000, 6), FREQUENCIES) > loudnessOf(bumpAt(30, 6), FREQUENCIES) + 0.3);
});

test('the K-weighting counts 10 kHz 3 to 4 dB over 1 kHz', () => {
	const narrow = (hz: number) => FREQUENCIES.map((frequency) => (Math.abs(Math.log2(frequency / hz)) < 0.02 ? 0 : -200));
	const at1k = loudnessOf(narrow(1000), FREQUENCIES);
	const at10k = loudnessOf(narrow(10000), FREQUENCIES);
	// The shelf reaches +4 dB, and it's already started rising by 1 kHz.
	assert.ok(at10k - at1k > 3 && at10k - at1k < 4, `${at10k - at1k}`);
});
