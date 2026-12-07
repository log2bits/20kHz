// Human ear responses, one group per kind of headphone. Over-ears get blocked-canal diffuse
// fields from HRTF databases, and in-ears get how one in-ear sounds at 25 people's eardrums.
// Each ear is drawn against its group's median ear, so a group reads as how far real ears sit
// from a typical one, around 0 dB like every other compensated curve. That's also what the EQ's
// ear averaging is about. Each group's ears come in one file so the list can draw every ear at
// once, like a brand's products.

import type { AveragePreview } from './averages';
import type { CatalogEntry } from './catalog';
import type { DeviceKind } from './types';
import { averageOf, blankedOutside, resample } from './curveMath';
import { curveFromTexts, type LoadedCurve } from './loading';
import { plural } from './numberText';

interface EarGroup {
	name: string;
	/** The pack in catalog/ears that holds the group's ears. */
	pack: string;
	/** The band of ears the group's + adds, as a catalog id that isn't in the catalog. */
	spreadId: string;
	credit: string;
}

export const EAR_GROUPS: Record<DeviceKind, EarGroup> = {
	over_ear: { name: 'Human Diffuse Fields', pack: 'all.json', spreadId: 'ear-spread', credit: 'HUTUBS, ARI, CIPIC, LISTEN, BiLi and Crossmod HRTF databases' },
	iem: { name: 'Human Ear Canals', pack: 'canals.json', spreadId: 'canal-spread', credit: 'Hearpiece database, F. Denk and B. Kollmeier, University of Oldenburg, CC BY-SA 4.0' },
};
/** The band runs from this percentile of ears to its mirror. */
const SPREAD_PERCENTILE = 10;
const PACKS_URL = `${import.meta.env.BASE_URL}catalog/ears/`;
const EAR_ID_PREFIXES = ['ear-', 'canal-'];

/** Whether a catalog id is an ear's. Ears are already leveled at 500 Hz to 1 kHz the way the DF
 *  page levels DFs, and only cover their own data's frequencies. */
export function isEarId(catalogId: string | null): boolean {
	return EAR_ID_PREFIXES.some((prefix) => catalogId?.startsWith(prefix));
}

interface EarPack {
	frequencies: number[];
	/** Each ear by id, minus the median ear. */
	ears: Map<string, number[]>;
}

const packs = new Map<string, Promise<EarPack>>();

/** The value `share` of the way up `values` sorted, between the nearest two. */
function quantile(values: number[], share: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	const position = share * (sorted.length - 1);
	const below = Math.floor(position);
	const above = Math.min(below + 1, sorted.length - 1);
	return sorted[below] + (position - below) * (sorted[above] - sorted[below]);
}

/** At each frequency, the `share` quantile across the ears. */
function quantileCurve(ears: number[][], share: number): number[] {
	return ears[0].map((_, point) => quantile(ears.map((ear) => ear[point]), share));
}

/** A pack, fetched once and taken relative to its median ear. A failed fetch is tried again
 *  next time. */
function loadPack(file: string): Promise<EarPack> {
	let pack = packs.get(file);
	if (!pack) {
		pack = fetch(PACKS_URL + file).then(async (response) => {
			if (!response.ok) throw new Error(`the ear responses didn't load (${response.status})`);
			const { frequencies, ears } = (await response.json()) as { frequencies: number[]; ears: { id: string; values: number[] }[] };
			const median = quantileCurve(
				ears.map((ear) => ear.values),
				0.5,
			);
			return { frequencies, ears: new Map(ears.map((ear) => [ear.id, ear.values.map((value, point) => value - median[point])])) };
		});
		pack.catch(() => packs.delete(file));
		packs.set(file, pack);
	}
	return pack;
}

function curveText(frequencies: number[], values: number[]): string {
	return frequencies.map((frequency, point) => `${frequency} ${values[point]}`).join('\n');
}

/** One ear as a curve, read the way a file would be. */
export async function earCurve(entry: CatalogEntry): Promise<LoadedCurve> {
	if (!entry.earPack) throw new Error(`${entry.name} isn't in an ear pack`);
	const { frequencies, ears } = await loadPack(entry.earPack);
	const values = ears.get(entry.id);
	if (!values) throw new Error(`${entry.name} isn't in the ear responses`);
	return curveFromTexts([{ name: entry.name, text: curveText(frequencies, values) }]);
}

/** The band from the 10th to the 90th percentile of a group's ears, as the curves of bounds. */
export async function earSpread(kind: DeviceKind): Promise<{ upper: LoadedCurve; lower: LoadedCurve }> {
	const { frequencies, ears } = await loadPack(EAR_GROUPS[kind].pack);
	const all = [...ears.values()];
	const band = (percentile: number) => curveFromTexts([{ name: `${percentile}th percentile`, text: curveText(frequencies, quantileCurve(all, percentile / 100)) }]);
	return { upper: band(100 - SPREAD_PERCENTILE), lower: band(SPREAD_PERCENTILE) };
}

/** Every ear on the display grid, and their average. Each ear's `measurement` is its place in
 *  `entries`, which all come from one pack, so a row can pick it out. */
export async function earsPreview(entries: CatalogEntry[]): Promise<AveragePreview> {
	const file = entries[0]?.earPack;
	if (!file) return { curves: [], average: [], of: plural(0, 'ear') };
	const { frequencies, ears } = await loadPack(file);
	const curves = entries.flatMap((entry, index) => {
		const values = ears.get(entry.id);
		if (!values) return [];
		// Drawn the way an ear is once it's added, so a row's curve doesn't jump.
		return [{ values: blankedOutside(resample(frequencies, values), frequencies), label: entry.name, measurement: index, product: null }];
	});
	return { curves, average: averageOf(curves.map(({ values }) => values)), of: plural(curves.length, 'ear') };
}
