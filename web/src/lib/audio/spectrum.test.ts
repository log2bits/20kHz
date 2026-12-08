import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spectrumLine } from './spectrum.ts';

const SAMPLE_RATE = 48000;
const BINS = 4096;
const FREQUENCIES = [50, 100, 1000, 10000];

/** Bins for pink noise: power falling as 1 / frequency, so 3 dB an octave. */
function pinkBins(): Float32Array {
	const binWidth = SAMPLE_RATE / 2 / BINS;
	return Float32Array.from({ length: BINS }, (_, bin) => -10 * Math.log10(Math.max(bin, 1) * binWidth));
}

test('pink noise draws flat, centered on 0 dB', () => {
	for (const level of spectrumLine(pinkBins(), SAMPLE_RATE, FREQUENCIES)) assert.ok(level !== null && Math.abs(level) < 0.8, String(level));
});

test('silence drops out of the line', () => {
	assert.deepEqual(spectrumLine(new Float32Array(BINS).fill(-Infinity), SAMPLE_RATE, FREQUENCIES), [null, null, null, null]);
});
