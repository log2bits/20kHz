import assert from 'node:assert/strict';
import { test } from 'node:test';
import { averaged, correctionAt, nextName, type Measurement } from './measurement.ts';

const sweep = (name: string, response: number[], speakers: Measurement['speakers'] = 'both'): Measurement => ({
	id: name,
	name,
	takenAt: new Date(0),
	speakers,
	frequencies: [100, 1000],
	response,
	distortion: [Number.NaN, Number.NaN],
	noiseDbfs: -60,
	levelDbfs: -20,
	splCalibrated: false,
	averageOf: null,
	hidden: false,
});

test('seats count up for each set of speakers', () => {
	const done = [sweep('a', [0, 0]), sweep('b', [0, 0], 'left')];
	assert.equal(nextName(done, 'both'), 'Seat 2');
	assert.equal(nextName(done, 'left'), 'Left, seat 2');
	assert.equal(nextName(done, 'right'), 'Right, seat 1');
});

test('averaging is in power, so a dip at one seat counts for little', () => {
	const average = averaged([sweep('a', [0, 0]), sweep('b', [-20, 0])], 'avg');
	assert.ok(Math.abs(average.response[0] - 10 * Math.log10(0.505)) < 1e-9);
	assert.equal(average.response[1], 0);
	assert.equal(average.averageOf, 2);
	assert.equal(average.name, 'Average of 2');
});

test('a calibration is read on log frequency and held past its ends', () => {
	const calibration = { frequencies: [10, 1000], values: [2, 0], sensitivity_dbfs: null, serial: null };
	assert.equal(correctionAt(calibration, 100), 1);
	assert.equal(correctionAt(calibration, 5), 2);
	assert.equal(correctionAt(calibration, 20000), 0);
	assert.equal(correctionAt(null, 100), 0);
});
