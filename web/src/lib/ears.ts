// Human ear responses, in groups. Over-ears get blocked-canal diffuse fields from HRTF databases
// and three headphones measured on hundreds of people's ears, and in-ears get how one in-ear
// sounds at 25 people's eardrums. Each kind's groups list in its own mode, and Raw lists them all.
//
// Each ear is drawn against its group's median ear, taken as the reference rig's: the B&K 5128
// was built to be the average human head and ear, so an ear like the rig's is flat at 0 dB, the
// way a curve that matches its DF is. The data can't compare to the rig directly. The HRTFs and
// headphones were measured with the canal blocked, and the in-ear wasn't measured on a 5128. Then
// each ear is leveled to its median like every other curve. Each group's ears come in one file
// so the list can draw every ear at once, like a brand's products.

import type { AveragePreview } from './averages';
import type { CatalogEntry } from './catalog';
import type { DeviceKind } from './types';
import { averageOf, blankedOutside, levelOf, resample, shift } from './curveMath';
import { curveFromTexts, type LoadedCurve } from './loading';
import { plural } from './numberText';

export interface EarGroup {
	id: string;
	name: string;
	/** The kind of headphone the group's ears are for. */
	kind: DeviceKind;
	/** The pack in catalog/ears that holds the group's ears. */
	pack: string;
	/** The band of ears the group's + adds, as a catalog id that isn't in the catalog. */
	spreadId: string;
	credit: string;
	/** What the curves show, for the group's hover. */
	about: string;
}

export const EAR_GROUPS: readonly EarGroup[] = [
	{
		id: 'diffuse-fields',
		name: 'Human Diffuse Fields',
		kind: 'over_ear',
		pack: 'all.json',
		spreadId: 'ear-spread',
		credit: 'HUTUBS, ARI, CIPIC, LISTEN, BiLi and Crossmod HRTF databases',
		about: "Each ear's diffuse field against the median ear, taken as the 5128's, since it was built to be the average ear. An ear like the 5128's is flat.",
	},
	{
		id: 'headphone-fits',
		name: 'Human Headphone Fits',
		kind: 'over_ear',
		pack: 'fits.json',
		spreadId: 'fit-spread',
		credit: 'SONICOM HpEQ (CC BY-SA 4.0), ARI Headphones (CC BY-SA 3.0) and HUTUBS (CC BY 4.0)',
		about: "How an HD 650, HD 580 or HD 800S sounds at each ear, refit up to 10 times, against the median ear on the same headphone. An ear like the median is flat.",
	},
	{
		id: 'canals',
		name: 'Human Ear Canals',
		kind: 'iem',
		pack: 'canals.json',
		spreadId: 'canal-spread',
		credit: 'Hearpiece database, F. Denk and B. Kollmeier, University of Oldenburg, CC BY-SA 4.0',
		about: "How one in-ear sounds at each ear's eardrum, against the median ear, taken as the rig's, since rigs are built to be the average ear. An ear like the rig's is flat.",
	},
];

/** The groups a mode lists: its kind's, or every group in Raw, which has no kind. */
export function earGroupsFor(kind: DeviceKind | null): readonly EarGroup[] {
	return kind ? EAR_GROUPS.filter((group) => group.kind === kind) : EAR_GROUPS;
}

/** The band runs from this percentile of ears to its mirror. */
const SPREAD_PERCENTILE = 10;
const PACKS_URL = `${import.meta.env.BASE_URL}catalog/ears/`;
const EAR_ID_PREFIXES = ['ear-', 'fit-', 'canal-'];

/** Whether a catalog id is an ear's. Ears come leveled over their own data's frequencies, and
 *  only cover those. */
export function isEarId(catalogId: string | null): boolean {
	return EAR_ID_PREFIXES.some((prefix) => catalogId?.startsWith(prefix));
}

interface EarPack {
	frequencies: number[];
	/** Each ear by id, minus the median ear and leveled to its median. */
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

/** A pack, fetched once, each ear taken relative to the median ear and leveled to its
 *  median over the frequencies it has. A failed fetch is tried again next time. */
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
			const againstMedian = (values: number[]) => {
				const difference = values.map((value, point) => value - median[point]);
				return shift(difference, -levelOf(difference, frequencies));
			};
			return { frequencies, ears: new Map(ears.map((ear) => [ear.id, againstMedian(ear.values)])) };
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
export async function earSpread(group: EarGroup): Promise<{ upper: LoadedCurve; lower: LoadedCurve }> {
	const { frequencies, ears } = await loadPack(group.pack);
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
