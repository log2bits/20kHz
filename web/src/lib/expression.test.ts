import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, parse, references, tagList } from './expression.ts';

const curves = new Map<number, number[]>([
	[1, [1, 2, 3]],
	[2, [3, 4, 5]],
	[3, [0, 0, NaN]],
	[5, [10, 10, 10]],
]);
const run = (text: string) => evaluate(parse(text), curves, 3);

test('averages a range, skipping tags that are gone and gaps', () => {
	assert.deepEqual(run('avg(c1..c3)'), [4 / 3, 2, 4]);
	assert.deepEqual(run('mean(c1, c2)'), [2, 3, 4]);
});

test('adds the difference of two curves to a third', () => {
	assert.deepEqual(run('c5 + (c2 - c1)'), [12, 12, 12]);
	assert.deepEqual(run('c5 + c2 - c1'), [12, 12, 12]);
});

test('numbers apply at every point and precedence holds', () => {
	assert.deepEqual(run('c1 * 2 - 1'), [1, 3, 5]);
	assert.deepEqual(run('-c1 + 10 / 2'), [4, 3, 2]);
	assert.deepEqual(run('3'), [3, 3, 3]);
	assert.deepEqual(run('max(c1, 2.5)'), [2.5, 2.5, 3]);
});

test('reads ranges either way round and finds references', () => {
	assert.deepEqual(references(parse('avg(c5..c1) + c9'), [1, 2, 5, 9]), [1, 2, 5, 9]);
});

test('says what is wrong', () => {
	assert.throws(() => run('c4'), /no c4/);
	assert.throws(() => run('c1..c2'), /only works inside/);
	assert.throws(() => parse('avg(c1'), /Expected "\)"/);
	assert.throws(() => parse('foo(c1)'), /isn't a curve or a function/);
	assert.throws(() => parse('c1 c2'), /Didn't expect "c2"/);
	assert.throws(() => parse(''), /Type an expression/);
});

test('writes runs of tags as ranges', () => {
	assert.equal(tagList([7, 1, 2, 3, 4]), 'c1..c4, c7');
	assert.equal(tagList([1, 2, 5]), 'c1, c2, c5');
});
