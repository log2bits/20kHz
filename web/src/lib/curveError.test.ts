import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addErrors, pooledError, scaleError, sdsCovering, shapeError, type CurveError } from './curveError.ts';

const flat = (sd: number): CurveError => ({ total: [sd, sd], leftover: [sd, sd], shapes: [] });

test('independent errors add by variance and keep every shape', () => {
	const added = addErrors([flat(3), shapeError([4, 0])])!;
	assert.deepEqual(added.total, [5, 3]);
	assert.deepEqual(added.leftover, [3, 3]);
	assert.deepEqual(added.shapes, [[4, 0]]);
	assert.equal(addErrors([]), null);
});

test('the average of four independent measurements has half the error', () => {
	const halved = scaleError({ total: [2], leftover: [1], shapes: [[-2]] }, 1 / Math.sqrt(4));
	assert.deepEqual(halved, { total: [1], leftover: [0.5], shapes: [[-1]] });
});

test('a coverage turns into SDs either side like a normal spread', () => {
	assert.ok(Math.abs(sdsCovering(0.6827) - 1) < 1e-3);
	assert.ok(Math.abs(sdsCovering(0.95) - 1.96) < 1e-3);
	assert.equal(sdsCovering(0), 0);
});

test("a product's own scatter pulls its error toward it by how many measurements it has", () => {
	const typical: CurveError = { total: [2, 2], leftover: [1, 1], shapes: [[Math.sqrt(3), 0]] };
	// Typical counts as 4, own scatter of 4 dB from 5 measurements counts as 4: variances meet halfway.
	const pooled = pooledError(typical, [4, 2], 4, 4);
	const share = Math.sqrt((4 + 16) / 2) / 2;
	assert.ok(Math.abs(pooled.total[0] - 2 * share) < 1e-12);
	assert.ok(Math.abs(pooled.shapes[0][0] - Math.sqrt(3) * share) < 1e-12);
	assert.equal(pooled.total[1], 2);
	assert.deepEqual(pooledError(typical, [9, 9], 0, 4), typical);
});
