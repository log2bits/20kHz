import { test } from 'node:test';
import assert from 'node:assert/strict';
import { believedShare, estimateSd, estimatedResponse, measurementSd, ownUnitSd, type ResponseModel } from './responseEstimate.ts';

const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
/** Products differ by 3 dB everywhere. Sites measuring one agree in the first two points and
 *  disagree by 3 dB in the last two, like a steady bass and a treble that depends on the seat. */
const model: ResponseModel = { mean: [0, 0, 0, 0], betweenSd: [3, 3, 3, 3], withinSd: [0, 0, 3, 3] };

test('where sites agree, the estimate is the measurement', () => {
	const estimate = estimatedResponse([4, -4, 0, 0], model, 1);
	close(estimate[0], 4, 0.05);
	close(estimate[1], -4, 0.05);
});

test('where sites disagree as much as products do, half of a bump is believed', () => {
	const estimate = estimatedResponse([0, 0, 4, -4], model, 1);
	close(estimate[2], 2);
	close(estimate[3], -2);
});

test('a consensus of more sites believes more of a bump', () => {
	// 9 / (9 + 9 / 3) of it.
	close(believedShare(model, 3)[2], 0.75);
	close(estimatedResponse([0, 0, 4, -4], model, 3)[2], 3);
});

test('the level of the measurement stays', () => {
	estimatedResponse([10, 10, 10, 10], model, 1).forEach((value) => close(value, 10));
});

test('a bump is pulled toward the typical product, not toward zero', () => {
	const typical: ResponseModel = { ...model, mean: [0, 0, 6, 0] };
	// The typical product sits 6 dB up at the third point, and this one sits at 2, so half of
	// its 4 dB below the typical is believed. The other points balance the level.
	close(estimatedResponse([1, 1, 2, 0], typical, 1)[2], 4, 0.2);
});

test('the estimate is sure where sites agree and unsure where they disagree', () => {
	const sd = estimateSd(model, 1);
	close(sd[0], 0);
	// sqrt(9 * 9 / 18)
	close(sd[2], Math.sqrt(4.5));
	assert.ok(estimateSd(model, 3)[2] < sd[2], 'more sites, surer');
});

test("one listener's own unit adds a fresh site's spread to the product's uncertainty", () => {
	const model: ResponseModel = { mean: [0, 0], betweenSd: [2, 2], withinSd: [1, 3] };
	const productSd = estimateSd(model, 4);
	const own = ownUnitSd(model, productSd);
	own.forEach((sd, point) => assert.ok(Math.abs(sd - Math.sqrt(productSd[point] ** 2 + model.withinSd[point] ** 2)) < 1e-12));
	assert.deepEqual(measurementSd(model, 4), [0.5, 1.5]);
});
