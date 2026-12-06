import { test } from 'node:test';
import assert from 'node:assert/strict';
import { densityPixels, type DensityStrip } from './densityImage.ts';

const WIDTH = 10;
const HEIGHT = 41;
const flat: DensityStrip = { xs: [0, WIDTH], centers: [20.5, 20.5], spreads: [5, 5], reach: 2, color: [255, 0, 0], peak: 0.5 };
const alphaAt = (pixels: Uint8ClampedArray, row: number) => pixels[(row * WIDTH + 4) * 4 + 3];

test('the shade is darkest on the line and fades like a normal spread', () => {
	const pixels = densityPixels([flat], WIDTH, HEIGHT, 1);
	assert.equal(alphaAt(pixels, 20), Math.round(0.5 * 255));
	// One SD out, exp(-1/2) as dark.
	assert.ok(Math.abs(alphaAt(pixels, 25) - 0.5 * 255 * Math.exp(-0.5)) < 1);
	assert.equal(alphaAt(pixels, 15), alphaAt(pixels, 25));
	assert.equal(pixels[(20 * WIDTH + 4) * 4], 255);
});

test('the shade stops at its reach', () => {
	const pixels = densityPixels([flat], WIDTH, HEIGHT, 1);
	assert.equal(alphaAt(pixels, 31), 0);
	assert.equal(alphaAt(pixels, 9), 0);
});

test('a missing point leaves a gap', () => {
	const gapped: DensityStrip = { ...flat, xs: [0, 5, WIDTH], centers: [20.5, NaN, 20.5], spreads: [5, 5, 5] };
	const pixels = densityPixels([gapped], WIDTH, HEIGHT, 1);
	assert.equal(alphaAt(pixels, 20), 0);
});
