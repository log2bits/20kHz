import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bandLevels, binPowers, weightingDb, weightedLevel, PowerAverage } from './levels.ts';

const FFT_SIZE = 8192;
const SAMPLE_RATE = 48000;
const BIN_HZ = SAMPLE_RATE / FFT_SIZE;

/** What an AnalyserNode reports for `samples`: a Blackman window, then 20 log10 of |X| / N. */
function analyserDb(samples: Float64Array): Float32Array {
	const length = samples.length;
	const out = new Float32Array(length / 2);
	const windowed = samples.map((sample, index) => {
		const share = index / length;
		return sample * (0.42 - 0.5 * Math.cos(2 * Math.PI * share) + 0.08 * Math.cos(4 * Math.PI * share));
	});
	for (let bin = 0; bin < length / 2; bin++) {
		let re = 0;
		let im = 0;
		for (let index = 0; index < length; index++) {
			const angle = (-2 * Math.PI * bin * index) / length;
			re += windowed[index] * Math.cos(angle);
			im += windowed[index] * Math.sin(angle);
		}
		out[bin] = 20 * Math.log10(Math.hypot(re, im) / length);
	}
	return out;
}

test('a full-scale sine reads -3 dBFS, in its band and in total', () => {
	const size = 1024;
	// Between bins, so the window's spread counts.
	const cycles = 100.3;
	const samples = Float64Array.from({ length: size }, (_, index) => Math.sin((2 * Math.PI * cycles * index) / size));
	const powers = binPowers(analyserDb(samples));
	const binHz = SAMPLE_RATE / size;
	const [band] = bandLevels(powers, binHz, [cycles * binHz], 3);
	assert.ok(Math.abs(band + 3.01) < 0.3, `band ${band}`);
	assert.ok(Math.abs(weightedLevel(powers, binHz, 'Z') + 3.01) < 0.1);
});

test('A weighting is 0 at 1 kHz and about -19 dB at 100 Hz, C is flat in the middle', () => {
	assert.ok(Math.abs(weightingDb('A', 1000)) < 0.01);
	assert.ok(Math.abs(weightingDb('A', 100) + 19.1) < 0.1);
	assert.ok(Math.abs(weightingDb('C', 1000)) < 0.01);
	assert.ok(Math.abs(weightingDb('C', 31.5) + 3.0) < 0.1);
});

test('a narrow band with no bin in it takes the nearest one, scaled to its width', () => {
	const powers = new Float64Array(FFT_SIZE / 2).fill(1);
	const [narrow] = bandLevels(powers, BIN_HZ, [20], 48);
	assert.ok(narrow < 0, `${narrow}`);
});

test('a running mean settles on the average', () => {
	const average = new PowerAverage(Infinity);
	average.add(Float64Array.of(1), 0.1);
	const result = average.add(Float64Array.of(3), 0.1);
	assert.equal(result[0], 2);
});
