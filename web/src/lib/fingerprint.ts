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
	const rigsOf = (field: BuiltinDiffuseField) =>
		category === 'iem' ? field.iem_rigs : [...field.headphone_rigs, ...field.headphone_stand_ins.map((standIn) => standIn.rig)];
	const own = fields.filter((field) => field.id === df);
	const lookAlikes = fields.filter((field) => field.guessed_as === df);
	return [...new Set([...own, ...lookAlikes].flatMap(rigsOf))];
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
