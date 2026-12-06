import { test } from 'node:test';
import assert from 'node:assert/strict';
import { densityTable, halfWidthCovering, sharesBelow, type ErrorDistribution } from './errorDistribution.ts';

const SHARES = [0.001, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 0.999];
/** Evenly spread from -1 to +1 dB at one point, and from 0 to +2 dB, leaning up, at another. */
const even: ErrorDistribution = { shares: SHARES, quantiles: [SHARES.map((share) => -1 + 2 * share), SHARES.map((share) => 2 * share)] };
const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);

test('the share below a level follows the quantiles', () => {
	const [below, middle, above] = sharesBelow(even, 0, [-0.5, 0, 0.5]);
	close(below, 0.25);
	close(middle, 0.5);
	close(above, 0.75);
});

test('coverage counts both sides of the measurement, even when the spread leans one way', () => {
	close(halfWidthCovering(even, 0, 0.5), 0.5);
	close(halfWidthCovering(even, 0, 0.9), 0.9);
	// All of it sits above, so holding half takes the first 1 dB up.
	close(halfWidthCovering(even, 1, 0.5), 1);
	assert.equal(halfWidthCovering(even, 0, 0), 0);
});

test('the density is flat inside an even spread and adds up to all of it', () => {
	const table = densityTable(even, 0.05);
	const at = (point: number, level: number) => table.density[point * table.bins + Math.round((level - table.fromDb) / 0.05)];
	close(at(0, 0), 0.5, 0.02);
	close(at(1, 1), 0.5, 0.02);
	assert.ok(at(0, 1.5) < 0.01, 'nothing well past the top');
	const total = table.density.slice(0, table.bins).reduce((sum, value) => sum + value * 0.05, 0);
	close(total, 1, 0.001);
});
