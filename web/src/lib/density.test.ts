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
