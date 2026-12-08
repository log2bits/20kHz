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

test('pink noise draws flat', () => {
	const levels = spectrumLine(pinkBins(), SAMPLE_RATE, FREQUENCIES).map((level) => level ?? -Infinity);
	assert.ok(Math.max(...levels) - Math.min(...levels) < 0.8, levels.join(', '));
});

test('a band holds the power of every bin in it', () => {
	const binWidth = SAMPLE_RATE / 2 / BINS;
	const flatBins = new Float32Array(BINS).fill(-60);
	const [level] = spectrumLine(flatBins, SAMPLE_RATE, [10000]);
	const binsInBand = (10000 * (2 ** (1 / 12) - 2 ** (-1 / 12))) / binWidth;
	const analyserLoss = 10 * Math.log10(2 / 0.3046);
	assert.ok(Math.abs(level! - (-60 + 10 * Math.log10(binsInBand) + analyserLoss)) < 0.01, String(level));
});

test('silence drops out of the line', () => {
	assert.deepEqual(spectrumLine(new Float32Array(BINS).fill(-Infinity), SAMPLE_RATE, FREQUENCIES), [null, null, null, null]);
});
