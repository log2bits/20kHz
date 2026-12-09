import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chanceText, compensatedChance, dfChances, fingerprintRows, productChances, rigGroups } from './fingerprint.ts';
import type { BuiltinDiffuseField, RigName } from './core';

const field = (id: string, rigs: Partial<BuiltinDiffuseField>) =>
	({ id, name: id, iem_rigs: [], headphone_rigs: [], headphone_stand_ins: [], guessed_as: null, ...rigs }) as unknown as BuiltinDiffuseField;
const FIELDS = [
	field('iem', { iem_rigs: ['coupler', 'cheek'], headphone_stand_ins: [{ rig: 'pinna', teaches_guesser: true }] }),
	field('jm-1', { iem_rigs: ['head'], guessed_as: 'iem' }),
	field('5128', { headphone_rigs: ['head'] }),
];
const RIGS = [
	{ id: 'coupler', name: 'A coupler', short: 'Coupler', also_called: [] },
	{ id: 'cheek', name: 'A cheek', short: 'Cheek', also_called: [] },
	{ id: 'pinna', name: 'A pinna', short: 'Pinna', also_called: [] },
	{ id: 'head', name: 'A head', short: 'Head', also_called: [] },
] as RigName[];
const NAMES = new Map([['db-df-9', 'Some site DF']]);

test('an in-ear row names its first rig, with the rest and look-alike DFs as similar', () => {
	const [row] = fingerprintRows([{ looks: 'measurement', id: 'iem', category: 'iem', probability: 0.9 }], FIELDS, NAMES, RIGS);
	assert.equal(row.label, 'In-ear on Coupler');
	assert.deepEqual(row.similar, ['Cheek', 'Head']);
});

test('a headphone row uses headphone rigs and stand-ins, and a target says so', () => {
	const rows = fingerprintRows(
		[
			{ looks: 'target', id: 'iem', category: 'headphones', probability: 0.1 },
			{ looks: 'measurement', id: '5128', category: 'headphones', probability: 0.1 },
		],
		FIELDS,
		NAMES,
		RIGS,
	);
	assert.deepEqual(rows.map((row) => row.label), ['Headphone target, Pinna', 'Headphone on Head']);
});

test('a DF with no rigs is named after itself, and rows without a DF say what they are', () => {
	const rows = fingerprintRows(
		[
			{ looks: 'measurement', id: 'db-df-9', category: 'iem', probability: 0.1 },
			{ looks: 'unknown', probability: 0.1 },
		],
		FIELDS,
		NAMES,
		RIGS,
	);
	assert.equal(rows[0].label, 'In-ear on Some site DF');
	assert.equal(rows[1].df, undefined);
});

test('chances under 1% and over 99% read as bounds', () => {
	assert.deepEqual([0.0001, 0.004, 0.42, 0.996].map(chanceText), ['<1%', '<1%', '42%', '>99%']);
});

test("a kind's chance takes its share of the rows with the DF already off", () => {
	const rows = fingerprintRows(
		[
			{ looks: 'measurement', id: 'iem', category: 'iem', probability: 0.6 },
			{ looks: 'target', id: '5128', category: 'headphones', probability: 0.2 },
			{ looks: 'compensated_measurement', probability: 0.1 },
			{ looks: 'unknown', probability: 0.1 },
		],
		FIELDS,
		NAMES,
		RIGS,
	);
	const chances = productChances(rows);
	assert.ok(Math.abs(chances.iem - 0.675) < 1e-9 && Math.abs(chances.headphones - 0.225) < 1e-9 && chances.other === 0.1);
	assert.ok(Math.abs(compensatedChance(rows) - 1 / 9) < 1e-9);
});

test("a DF's chance adds its measurement and target rows within one kind", () => {
	const rows = fingerprintRows(
		[
			{ looks: 'measurement', id: 'iem', category: 'iem', probability: 0.4 },
			{ looks: 'target', id: 'iem', category: 'iem', probability: 0.3 },
			{ looks: 'measurement', id: 'db-df-9', category: 'iem', probability: 0.1 },
			{ looks: 'measurement', id: '5128', category: 'headphones', probability: 0.2 },
		],
		FIELDS,
		NAMES,
		RIGS,
	);
	const chances = dfChances(rows, 'iem');
	assert.ok(Math.abs(chances.get('iem')! - 0.875) < 1e-9 && !chances.has('5128'));
	assert.deepEqual(rigGroups('headphones', FIELDS), [{ df: 'iem', rigs: ['pinna'] }, { df: '5128', rigs: ['head'] }]);
});
