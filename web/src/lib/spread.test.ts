import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeOf } from './spread.ts';

test('the range runs from the lowest curve to the highest at each point', () => {
	assert.deepEqual(rangeOf([[0, 50], [4, 10], [2, 30]]), { lower: [0, 10], upper: [4, 50] });
});
