import { test } from 'node:test';
import assert from 'node:assert/strict';
import { psychoacousticSmooth } from './psychoacoustic.ts';

const POINTS = 480;
const frequencies = Array.from({ length: POINTS }, (_, index) => 20 * 1000 ** (index / (POINTS - 1)));
const nearestIndex = (hz: number) => frequencies.reduce((best, frequency, index) => (Math.abs(frequency - hz) < Math.abs(frequencies[best] - hz) ? index : best), 0);

test('a flat curve stays flat', () => {
	const smoothed = psychoacousticSmooth(frequencies.map(() => 3), frequencies);
	smoothed.forEach((value) => assert.ok(Math.abs(value - 3) < 1e-9));
});

test('a peak keeps more of its height than a dip of the same depth keeps', () => {
	const at = nearestIndex(5000);
	const peak = psychoacousticSmooth(frequencies.map((_, index) => (index === at ? 10 : 0)), frequencies)[at];
	const dip = psychoacousticSmooth(frequencies.map((_, index) => (index === at ? -10 : 0)), frequencies)[at];
	assert.ok(peak > 0 && dip < 0);
	assert.ok(peak > -dip, `peak ${peak.toFixed(2)} dB, dip ${dip.toFixed(2)} dB`);
});

test('the window is wider in the bass than in the treble', () => {
	const spreadOf = (hz: number) => {
		const at = nearestIndex(hz);
		const smoothed = psychoacousticSmooth(frequencies.map((_, index) => (index === at ? 10 : 0)), frequencies);
		return smoothed.filter((value) => value > 1e-6).length;
	};
	assert.ok(spreadOf(50) > spreadOf(5000));
});
