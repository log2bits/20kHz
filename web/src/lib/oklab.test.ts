import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oklabMix } from './oklab.ts';

const BLUE: [number, number, number] = [0.31, 0.55, 1];
const WHITE: [number, number, number] = [1, 1, 1];

test('a mix keeps its ends', () => {
	oklabMix(BLUE, WHITE, 0).forEach((channel, index) => assert.ok(Math.abs(channel - BLUE[index]) < 1e-6));
	oklabMix(BLUE, WHITE, 1).forEach((channel) => assert.ok(Math.abs(channel - 1) < 1e-6));
});

test('halfway from black to white is half the perceived lightness, not half the sRGB value', () => {
	// OKLab lightness 0.5 is 0.125 in linear light, which is 0.389 in sRGB.
	oklabMix([0, 0, 0], WHITE, 0.5).forEach((channel) => assert.ok(Math.abs(channel - 0.389) < 0.001, String(channel)));
});
