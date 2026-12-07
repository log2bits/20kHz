import { test } from 'node:test';
import assert from 'node:assert/strict';
import { believedShare, estimatedResponse, type ResponseModel } from './responseEstimate.ts';

const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
/** Products differ by 3 dB everywhere. Sites measuring one agree in the first two points and
 *  disagree by 3 dB in the last two, like a steady bass and a treble that depends on the seat. */
const model: ResponseModel = { mean: [0, 0, 0, 0], betweenSd: [3, 3, 3, 3], withinSd: [0, 0, 3, 3] };

test('where sites agree, the estimate is the measurement', () => {
	const estimate = estimatedResponse([4, -4, 0, 0], model);
	close(estimate[0], 4, 0.05);
	close(estimate[1], -4, 0.05);
});

test('where sites disagree as much as products do, half of a bump is believed', () => {
	const estimate = estimatedResponse([0, 0, 4, -4], model);
	close(estimate[2], 2);
	close(estimate[3], -2);
});

test('the share believed is the products spread over both spreads', () => {
	close(believedShare(model)[0], 1);
	close(believedShare(model)[2], 0.5);
});

test('the level of the measurement stays', () => {
	estimatedResponse([10, 10, 10, 10], model).forEach((value) => close(value, 10));
});

test('a bump is pulled toward the typical product, not toward zero', () => {
	const typical: ResponseModel = { ...model, mean: [0, 0, 6, 0] };
	// The typical product sits 6 dB up at the third point, and this one sits at 2, so half of
	// its 4 dB below the typical is believed. The other points balance the level.
	close(estimatedResponse([1, 1, 2, 0], typical)[2], 4, 0.2);
});
