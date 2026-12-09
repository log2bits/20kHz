// A curve's fingerprint: every rig and kind its raw shape could come from, as rows people can
// read. Each row names the kind of product, whether it's a measurement or a target, and the
// first rig whose curves take that row's DF off, with the rest of those rigs as similar ones.

import type { DfGuess, ProductCategory } from './database.svelte';
import type { BuiltinDiffuseField, RigName } from './core';

const PERCENT = 100;
const KIND_WORDS: Record<ProductCategory, string> = { iem: 'In-ear', headphones: 'Headphone' };
const OTHER_LABELS = {
	compensated_measurement: 'Measurement with its DF already off',
	compensated_target: 'Target with its DF already off',
	unknown: 'Something else, like a speaker',
};

export interface FingerprintRow {
	key: string;
	looks: DfGuess['looks'];
	/** The kind of product, for a row with a DF. */
	category?: ProductCategory;
	/** The DF to take off, for a row with one. */
	df?: string;
	label: string;
	/** The other rigs whose curves look the same and take the same DF off. */
	similar: string[];
	probability: number;
}

/** Each guess as a row, likeliest first, as the guesses come. */
export function fingerprintRows(guesses: DfGuess[], fields: BuiltinDiffuseField[], dfNames: Map<string, string>, rigs: RigName[]): FingerprintRow[] {
	const shortName = (id: string) => rigs.find((rig) => rig.id === id)?.short ?? id;
	return guesses.map((guess) => {
		if (!('id' in guess)) return { key: guess.looks, looks: guess.looks, label: OTHER_LABELS[guess.looks], similar: [], probability: guess.probability };
		const [first, ...similar] = rigsTakingOff(guess.id, guess.category, fields).map(shortName);
		const kind = KIND_WORDS[guess.category];
		const where = first ?? dfNames.get(guess.id) ?? guess.id;
		const label = guess.looks === 'target' ? `${kind} target, ${where}` : `${kind} on ${where}`;
		return { key: `${guess.looks}-${guess.category}-${guess.id}`, looks: guess.looks, category: guess.category, df: guess.id, label, similar, probability: guess.probability };
	});
}

/** The rigs whose `category` curves take `df` off, its own first, then those of DFs the
 *  fingerprint names as this one. */
function rigsTakingOff(df: string, category: ProductCategory, fields: BuiltinDiffuseField[]): string[] {
	const own = fields.filter((field) => field.id === df);
	const lookAlikes = fields.filter((field) => field.guessed_as === df);
	return [...new Set([...own, ...lookAlikes].flatMap((field) => ownRigs(field, category)))];
}

function ownRigs(field: BuiltinDiffuseField, category: ProductCategory): string[] {
	return category === 'iem' ? field.iem_rigs : [...field.headphone_rigs, ...field.headphone_stand_ins.map((standIn) => standIn.rig)];
}

/** What a curve could be in the app's terms: a product of one kind or something else. */
export type ProductChoice = ProductCategory | 'other';

const sumOf = (rows: FingerprintRow[]) => rows.reduce((sum, row) => sum + row.probability, 0);

/** The chance it's an in-ear, a headphone or something else. Rows with the DF already off don't
 *  say which kind, so they split between the two kinds as the rest do. */
export function productChances(rows: FingerprintRow[]): Record<ProductChoice, number> {
	const iem = sumOf(rows.filter((row) => row.category === 'iem'));
	const headphones = sumOf(rows.filter((row) => row.category === 'headphones'));
	const compensated = sumOf(rows.filter((row) => row.looks.startsWith('compensated')));
	const iemShare = iem + headphones > 0 ? iem / (iem + headphones) : 1 / 2;
	return { iem: iem + compensated * iemShare, headphones: headphones + compensated * (1 - iemShare), other: sumOf(rows.filter((row) => row.looks === 'unknown')) };
}

/** The chance it already has its DF off, if it's a headphone or an in-ear at all. */
export function compensatedChance(rows: FingerprintRow[]): number {
	const known = sumOf(rows.filter((row) => row.looks !== 'unknown'));
	return known > 0 ? sumOf(rows.filter((row) => row.looks.startsWith('compensated'))) / known : 0;
}

/** Each DF's chance for a raw curve of `category`, measurement and target together, since both
 *  take the same DF off. */
export function dfChances(rows: FingerprintRow[], category: ProductCategory): Map<string, number> {
	const raw = rows.filter((row) => row.df && row.category === category);
	const total = sumOf(raw);
	const chances = new Map<string, number>();
	for (const row of raw) chances.set(row.df!, (chances.get(row.df!) ?? 0) + (total > 0 ? row.probability / total : 0));
	return chances;
}

/** The rigs whose `category` curves take each built-in DF off, by DF, in the DF list's order.
 *  DFs no rig of that kind takes are left out. */
export function rigGroups(category: ProductCategory, fields: BuiltinDiffuseField[]): { df: string; rigs: string[] }[] {
	return fields.map((field) => ({ df: field.id, rigs: ownRigs(field, category) })).filter((group) => group.rigs.length > 0);
}

/** The key of the row a curve's DF is, the likeliest when a measurement and a target share it.
 *  `df` is null for a curve with no DF, which is the row that says its DF is already off. */
export function rowInUse(rows: FingerprintRow[], df: string | null, category: ProductCategory | null): string | null {
	const inUse = rows.find((row) => (df === null ? row.looks.startsWith('compensated') : row.df === df && row.category === category));
	return inUse?.key ?? null;
}

/** A chance as people read it. Below 1% it's only "<1%", since that's all that matters there. */
export function chanceText(probability: number): string {
	const percent = probability * PERCENT;
	if (percent < 1) return '<1%';
	if (percent > PERCENT - 1) return '>99%';
	return `${Math.round(percent)}%`;
}
