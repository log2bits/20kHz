import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchText } from './searchText.ts';

test('a squig.link share link searches for the curve it shares', () => {
	assert.equal(searchText('https://squig.link/lab/jaraba/?share=DAISO_1657'), 'DAISO 1657');
	assert.equal(searchText('https://crinacle.squig.link/?share=Moondrop_Aria,Harman_IE_2019'), 'Moondrop Aria');
});

test('anything else searches as typed', () => {
	assert.equal(searchText('hd 600'), 'hd 600');
	assert.equal(searchText('https://example.com/page'), 'https://example.com/page');
});
