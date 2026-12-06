import { test } from 'node:test';
import assert from 'node:assert/strict';
import { densityPixels, type DensityStrip } from './densityImage.ts';

const WIDTH = 10;
const HEIGHT = 41;
const flat: DensityStrip = { xs: [0, WIDTH], centers: [20.5, 20.5], spreads: [5, 5], ink: 2.5, maxPeak: 0.9, color: [255, 0, 0] };
const alphaAt = (pixels: Uint8ClampedArray, row: number) => pixels[(row * WIDTH + 4) * 4 + 3];

test('the shade is darkest on the line and fades like a normal spread', () => {
	const pixels = densityPixels([flat], WIDTH, HEIGHT, 1);
	assert.equal(alphaAt(pixels, 20), Math.round(0.5 * 255));
	// One SD out, exp(-1/2) as dark.
	assert.ok(Math.abs(alphaAt(pixels, 25) - 0.5 * 255 * Math.exp(-0.5)) < 1);
	assert.equal(alphaAt(pixels, 15), alphaAt(pixels, 25));
	assert.equal(pixels[(20 * WIDTH + 4) * 4], 255);
});

test('the shade fades out to nothing with no edge', () => {
	const pixels = densityPixels([flat], WIDTH, HEIGHT, 1);
	const alphas = Array.from({ length: 21 }, (_, step) => alphaAt(pixels, 20 + step));
	assert.ok(alphas.every((alpha, step) => step === 0 || alpha <= alphas[step - 1]));
	assert.equal(alphas[20], 0);
	// Three SDs out it is all but gone.
	assert.ok(alphas[15] <= 2);
});

test('every column holds the same shade, so a wider spread is fainter', () => {
	const wide = densityPixels([{ ...flat, spreads: [10, 10] }], WIDTH, HEIGHT, 1);
	assert.ok(Math.abs(alphaAt(wide, 20) - 0.25 * 255) < 1);
	const narrow = densityPixels([{ ...flat, spreads: [1, 1] }], WIDTH, HEIGHT, 1);
	assert.ok(Math.abs(alphaAt(narrow, 20) - 0.9 * 255) < 1);
});

test('a missing point leaves a gap', () => {
	const gapped: DensityStrip = { ...flat, xs: [0, 5, WIDTH], centers: [20.5, NaN, 20.5], spreads: [5, 5, 5] };
	const pixels = densityPixels([gapped], WIDTH, HEIGHT, 1);
	assert.equal(alphaAt(pixels, 20), 0);
});
