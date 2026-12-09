import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeLabel, soundProfile } from './soundProfile.ts';
import type { ToneCurve } from './soundPercentile.ts';

const FREQUENCIES = Array.from({ length: 200 }, (_, index) => 20 * 800 ** (index / 199));

/** A tone curve with `level` dB from `from` to `to` Hz and 0 everywhere else. */
function toneWith(...shelves: [from: number, to: number, level: number][]): ToneCurve {
	const levels = FREQUENCIES.map((frequency) => shelves.reduce((sum, [from, to, level]) => sum + (frequency >= from && frequency <= to ? level : 0), 0));
	return { frequencies: FREQUENCIES, levels, halfWidths: FREQUENCIES.map(() => 2) };
}

test('a flat curve is neutral and close to what most people like', () => {
	const profile = soundProfile(toneWith())!;
	assert.equal(profile.label, 'Neutral');
	assert.equal(profile.line, 'Close to what most people like.');
});

test('bass and treble both well up is V-shaped, a little up is U-shaped', () => {
	assert.equal(shapeLabel(4, 4), 'V-shaped');
	assert.equal(shapeLabel(2, 2), 'U-shaped');
});

test('a tilt down toward the treble reads warm, steeper is warm, not warm neutral', () => {
	assert.equal(shapeLabel(2, -2), 'Warm neutral');
	assert.equal(shapeLabel(3, -3), 'Warm');
	assert.equal(shapeLabel(-3, 3), 'Bright');
});

test('the plain line names the bands most off, low to high', () => {
	const profile = soundProfile(toneWith([60, 250, 5], [5000, 10000, -2]))!;
	assert.equal(profile.line, 'Bassy, with a lot of punch. Smooth treble.');
});

test('the plain line stops at three bands', () => {
	const profile = soundProfile(toneWith([20, 60, 4], [60, 250, 4], [500, 2000, -2], [5000, 10000, 3], [10000, 16000, 5]))!;
	assert.equal(profile.line.split('. ').length, 3);
});
