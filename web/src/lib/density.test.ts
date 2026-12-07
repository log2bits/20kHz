import { test } from 'node:test';
import assert from 'node:assert/strict';
import { densityOf } from './density.ts';

const at = (density: ReturnType<typeof densityOf>, db: number) => {
	const row = Math.floor(((density.highDb - db) / (density.highDb - density.lowDb)) * density.rows);
	return density.values[row * density.columns];
};

test('two groups of curves show two bright levels with a dim gap between', () => {
	const density = densityOf([[0], [0.2], [-0.2], [10], [10.2], [9.8]]);
	assert.ok(at(density, 0) > 200 && at(density, 10) > 200, `${at(density, 0)} ${at(density, 10)}`);
	assert.ok(at(density, 5) < 10, `${at(density, 5)}`);
});

test('it runs a little past the highest and lowest curve', () => {
	const density = densityOf([[0], [10]]);
	assert.ok(density.highDb > 10 && density.lowDb < 0);
});

/** The lowest and highest curve are the haze's edges, so it's read just inside them. */
const INSIDE_DB = 0.15;

test('two curves in one place show twice as bright as one alone', () => {
	const density = densityOf([[0], [0], [10]]);
	const [pair, lone] = [at(density, INSIDE_DB), at(density, 10 - INSIDE_DB)];
	assert.ok(Math.abs(pair / lone - 2) < 0.1, `${pair} vs ${lone}`);
});

test('nothing shows past the highest and lowest curve', () => {
	const density = densityOf([[0], [10]]);
	assert.equal(at(density, 10 + INSIDE_DB), 0);
	assert.equal(at(density, -INSIDE_DB), 0);
});
