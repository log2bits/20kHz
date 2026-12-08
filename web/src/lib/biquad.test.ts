import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainResponseDb, coefficientsOf, responseDb } from './biquad.ts';

const RATE = 48000;
const near = (actual: number, expected: number, within = 0.01) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not near ${expected}`);

test('a peak has its gain at its center and none far away', () => {
	const peak = coefficientsOf({ type: 'peak', frequency: 1000, gain: 6, q: 1 }, RATE);
	near(responseDb(peak, 1000, RATE), 6);
	near(responseDb(peak, 20, RATE), 0, 0.05);
});

test('shelves reach their gain on their own side', () => {
	const low = coefficientsOf({ type: 'low_shelf', frequency: 100, gain: -4, q: 0.7 }, RATE);
	near(responseDb(low, 20, RATE), -4, 0.1);
	near(responseDb(low, 10000, RATE), 0, 0.05);
	const high = coefficientsOf({ type: 'high_shelf', frequency: 5000, gain: 3, q: 0.7 }, RATE);
	near(responseDb(high, 18000, RATE), 3, 0.2);
});

test('a chain adds its filters and the preamp', () => {
	const filters = [
		{ type: 'peak' as const, frequency: 1000, gain: 3, q: 2 },
		{ type: 'peak' as const, frequency: 1000, gain: 2, q: 2 },
	];
	near(chainResponseDb(filters, -1, [1000], RATE)[0], 4);
});

test('a filter at zero gain passes everything', () => {
	assert.deepEqual(coefficientsOf({ type: 'peak', frequency: 1000, gain: 0, q: 1 }, RATE), [1, 0, 0, 0, 0]);
});
