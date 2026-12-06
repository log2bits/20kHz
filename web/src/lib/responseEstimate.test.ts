import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimatedResponse, type LowRankSpread, type ResponseModel } from './responseEstimate.ts';

const POINTS = 4;
const close = (actual: number, expected: number, tolerance = 0.01) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
const independent = (sds: number[]): LowRankSpread => ({ total: sds, leftover: sds, shapes: [] });
/** Products differ by 3 dB everywhere. Measurements of one agree in the first two points and
 *  disagree by 3 dB in the last two, like a steady bass and a treble that depends on the seat. */
const model: ResponseModel = { mean: new Array(POINTS).fill(0), between: independent([3, 3, 3, 3]), within: independent([0, 0, 3, 3]) };

test('where measurements agree, the estimate is the measurement', () => {
	const estimate = estimatedResponse([4, -4, 0, 0], model, 1);
	close(estimate[0], 4, 0.05);
	close(estimate[1], -4, 0.05);
});

test('where measurements disagree as much as products do, half of a bump is believed', () => {
	const estimate = estimatedResponse([0, 0, 4, -4], model, 1);
	close(estimate[2], 2);
	close(estimate[3], -2);
});

test('averaging more measurements believes more of a bump', () => {
	const estimate = estimatedResponse([0, 0, 4, -4], model, 3);
	// 9 / (9 + 9 / 3) of it.
	close(estimate[2], 3);
});

test('the level of the measurement stays', () => {
	const estimate = estimatedResponse([10, 10, 10, 10], model, 1);
	estimate.forEach((value) => close(value, 10));
});

test('a shape shared by many points pulls them together', () => {
	// Measurements of one product tilt the last two points together by 3 dB, nothing else.
	const tilt: LowRankSpread = { total: [0, 0, 3, 3], leftover: [0, 0, 0, 0], shapes: [[0, 0, 3, 3]] };
	const shaped: ResponseModel = { ...model, within: tilt };
	// Both up together looks like the tilt, which moves the pair 18 dB squared that way against
	// products' 9, so a third of it is believed. The low pair balances the level.
	const together = estimatedResponse([-2, -2, 4, 4], shaped, 1);
	close(together[2], 4 / 3, 0.05);
	// One up and one down isn't the tilt at all, so it's believed.
	const apart = estimatedResponse([0, 0, 4, -4], shaped, 1);
	close(apart[2], 4, 0.05);
});
