import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addErrors, resizedError, type CurveError } from './curveError.ts';

const flat = (sd: number): CurveError => ({ total: [sd, sd], leftover: [sd, sd], shapes: [] });

test('independent errors add by variance and keep every shape', () => {
	const added = addErrors([flat(3), { total: [4, 0], leftover: [0, 0], shapes: [[4, 0]] }])!;
	assert.deepEqual(added.total, [5, 3]);
	assert.deepEqual(added.leftover, [3, 3]);
	assert.deepEqual(added.shapes, [[4, 0]]);
	assert.equal(addErrors([]), null);
});

test('resizing changes every part by the same share at each point', () => {
	const resized = resizedError({ total: [2, 2], leftover: [1, 1], shapes: [[-2, 1]] }, [0.5, 3]);
	assert.deepEqual(resized, { total: [1, 6], leftover: [0.5, 3], shapes: [[-1, 3]] });
});
