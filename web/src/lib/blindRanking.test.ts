import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BlindRanking } from './blindRanking.ts';

/** Answers every question by the true order, so the ranking should come out in it. */
function rankByTruth(truth: number[], seed: number): BlindRanking<number> {
	let state = seed;
	const random = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
	const ranking = new BlindRanking(truth, random);
	for (let question = ranking.question; question; question = ranking.question) ranking.answer(truth.indexOf(question.x) < truth.indexOf(question.y) ? 'x' : 'y');
	return ranking;
}

test('consistent picks give the true order', () => {
	const truth = [4, 1, 3, 0, 2];
	for (let seed = 1; seed < 20; seed++) assert.deepEqual(rankByTruth(truth, seed).ranking, truth);
});

test('five presets take at most 8 picks', () => {
	for (let seed = 1; seed < 20; seed++) assert.ok(rankByTruth([0, 1, 2, 3, 4], seed).answered <= 8);
	assert.equal(BlindRanking.picksFor(5), 8);
});

test('one item needs no picks', () => {
	const ranking = new BlindRanking(['only']);
	assert.equal(ranking.question, null);
	assert.deepEqual(ranking.ranking, ['only']);
});
