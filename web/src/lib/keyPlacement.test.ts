import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestCorner, cornerBox, CORNERS, type Box, type Corner, type Point } from './keyPlacement.ts';

const PLOT = { width: 1000, height: 500 };
const KEY = { width: 200, height: 60 };
const INSETS = { left: 40, right: 10, top: 10, bottom: 20 };
const boxes = Object.fromEntries(CORNERS.map((corner) => [corner, cornerBox(corner, KEY, PLOT, INSETS)])) as Record<Corner, Box>;

/** A flat line across the plot at height `y`, one point every 5 pixels. */
function flatLine(y: number): Point[] {
	return Array.from({ length: PLOT.width / 5 }, (_, index) => ({ x: index * 5, y, weight: 1 }));
}

test('corners sit inside the plot, clear of the insets', () => {
	assert.deepEqual(boxes['top-left'], { left: 40, top: 10, width: 200, height: 60 });
	assert.deepEqual(boxes['bottom-right'], { left: 790, top: 420, width: 200, height: 60 });
});

test('with nothing drawn, the key goes top left', () => {
	assert.equal(bestCorner(boxes, [], [], null), 'top-left');
});

test('a line along the top sends the key to the bottom', () => {
	assert.equal(bestCorner(boxes, flatLine(40), [], null), 'bottom-left');
});

test('a line only on the left sends the key right', () => {
	const leftHalf = flatLine(40).filter((point) => point.x < 500);
	assert.equal(bestCorner(boxes, leftHalf, [], null), 'top-right');
});

test('a band across the top counts too', () => {
	const spans = Array.from({ length: 100 }, (_, index) => ({ x: index * 10, top: 0, bottom: 100, weight: 1 }));
	assert.equal(bestCorner(boxes, [], spans, null), 'bottom-left');
});

test('the key stays put unless another corner is clearly better', () => {
	const fewPoints: Point[] = [{ x: 100, y: 30, weight: 1 }];
	assert.equal(bestCorner(boxes, fewPoints, [], 'top-left'), 'top-left');
	assert.equal(bestCorner(boxes, flatLine(40), [], 'top-left'), 'bottom-left');
});

test('a corner left out is never picked', () => {
	const leftHalf = flatLine(40).filter((point) => point.x < 500);
	assert.equal(bestCorner(boxes, leftHalf, [], 'top-right', ['top-left', 'bottom-left', 'bottom-right']), 'bottom-left');
});
