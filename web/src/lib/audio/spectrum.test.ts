import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendBass, SpectrumReader, spectrumPlan } from './spectrum.ts';

const SAMPLE_RATE = 48000;
const BINS = 8192;
const BIN_WIDTH = SAMPLE_RATE / 2 / BINS;
/** A point per pixel on a 1000 pixel wide graph from 20 Hz to 20 kHz. */
const FREQUENCIES = Array.from({ length: 1000 }, (_, pixel) => 20 * 1000 ** (pixel / 999));

function levelsOf(bins: Float32Array): Float32Array {
	const levels = new Float32Array(FREQUENCIES.length);
	new SpectrumReader(spectrumPlan(FREQUENCIES, BINS, SAMPLE_RATE, 1 / 24)).read(bins, levels);
	return levels;
}

/** Bins for pink noise: power falling as 1 / frequency, so 3 dB an octave. */
function pinkBins(): Float32Array {
	return Float32Array.from({ length: BINS }, (_, bin) => -10 * Math.log10(Math.max(bin, 1) * BIN_WIDTH));
}

test('pink noise draws flat', () => {
	const levels = [...levelsOf(pinkBins())].slice(1);
	assert.ok(Math.max(...levels) - Math.min(...levels) < 0.8, `${Math.min(...levels)} to ${Math.max(...levels)}`);
});

test('a level holds the power of a sixth of an octave', () => {
	const levels = levelsOf(new Float32Array(BINS).fill(-60));
	const point = FREQUENCIES.findIndex((frequency) => frequency >= 10000);
	const binsInBand = (FREQUENCIES[point] * (2 ** (1 / 12) - 2 ** (-1 / 12))) / BIN_WIDTH;
	const analyserLoss = 10 * Math.log10(2 / 0.3046);
	assert.ok(Math.abs(levels[point] - (-60 + 10 * Math.log10(binsInBand) + analyserLoss)) < 0.01, String(levels[point]));
});

test('the low end eases between bins instead of stepping', () => {
	const bins = new Float32Array(BINS).fill(-100);
	bins[10] = -40;
	const levels = [...levelsOf(bins)];
	const nearPeak = FREQUENCIES.map((frequency, point) => ({ frequency, level: levels[point] })).filter(({ frequency }) => frequency > 8 * BIN_WIDTH && frequency < 12 * BIN_WIDTH);
	const distinct = new Set(nearPeak.map(({ level }) => level.toFixed(3)));
	assert.ok(distinct.size > nearPeak.length / 2, `${distinct.size} levels over ${nearPeak.length} pixels`);
});

test('silence reads as -Infinity', () => {
	assert.ok([...levelsOf(new Float32Array(BINS).fill(-Infinity))].every((level) => level === -Infinity));
});

test('the long FFT draws under the crossover and the short one over it, blended between', () => {
	const frequencies = [50, 250, 2000];
	const levels = Float32Array.from([-10, -10, -10]);
	blendBass(frequencies, levels, Float32Array.from([-30, -30, -30]), 250, 1);
	assert.ok(Math.abs(levels[0] + 30) < 1e-6, String(levels[0]));
	assert.ok(levels[1] < -10 && levels[1] > -30, String(levels[1]));
	assert.ok(Math.abs(levels[2] + 10) < 1e-6, String(levels[2]));
});
