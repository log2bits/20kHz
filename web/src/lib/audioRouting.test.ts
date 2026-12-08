import { test } from 'node:test';
import assert from 'node:assert/strict';
import { columnsOf, playerPath, templateSetup, type AudioSetup } from './audioRouting.ts';

function counter(): () => string {
	let next = 0;
	return () => `n${next++}`;
}

test('the browser template plays through the picked EQ', () => {
	assert.deepEqual(playerPath(templateSetup('browser', counter())), { eqs: [null], gainDb: 0, reachesOutput: true });
});

test('gains add up and EQs stack in order', () => {
	const setup: AudioSetup = {
		nodes: [
			{ id: 'p', kind: 'player', name: 'Player' },
			{ id: 'a', kind: 'eq', name: 'A', presetId: 'one' },
			{ id: 'g', kind: 'gain', name: 'Gain', gainDb: -3 },
			{ id: 'b', kind: 'eq', name: 'B', presetId: null },
			{ id: 'o', kind: 'output', name: 'Out' },
		],
		wires: [
			{ from: 'p', to: 'a' },
			{ from: 'a', to: 'g' },
			{ from: 'g', to: 'b' },
			{ from: 'b', to: 'o' },
		],
	};
	assert.deepEqual(playerPath(setup), { eqs: ['one', null], gainDb: -3, reachesOutput: true });
});

test('a player wired nowhere is silent', () => {
	const setup: AudioSetup = { nodes: [{ id: 'p', kind: 'player', name: 'Player' }], wires: [] };
	assert.equal(playerPath(setup).reachesOutput, false);
});

test('every template keeps the player playing through the EQ', () => {
	for (const template of ['browser', 'everything', 'mediaAndGames', 'speakers'] as const) assert.deepEqual(playerPath(templateSetup(template, counter())), { eqs: [null], gainDb: 0, reachesOutput: true });
});

test('columns count from the inputs', () => {
	const setup = templateSetup('mediaAndGames', counter());
	const columns = columnsOf(setup);
	const columnOf = (name: string) => columns.get(setup.nodes.find((node) => node.name === name)!.id);
	assert.equal(columnOf('Media'), 0);
	assert.equal(columnOf('Games'), 0);
	assert.equal(columnOf('Mix'), 2);
	assert.equal(columnOf('Output'), 4);
});
