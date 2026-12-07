// Human ear responses from HRTF databases, for the Raw workspace. They come in one file so the
// list can draw every ear at once, like a brand's products.

import type { AveragePreview } from './averages';
import type { CatalogEntry } from './catalog';
import { averageOf, blankedOutside, resample } from './curveMath';
import { curveFromTexts, type LoadedCurve } from './loading';
import { plural } from './numberText';

export const EARS_GROUP_NAME = 'Human Diffuse Fields';
const PACK_URL = `${import.meta.env.BASE_URL}catalog/ears/all.json`;
const EAR_ID_PREFIX = 'ear-';

/** Whether a catalog id is an ear's. Ears are DFs, already leveled at 500 Hz to 1 kHz the way
 *  the DF page levels them, and only cover the pack's frequencies. */
export function isEarId(catalogId: string | null): boolean {
	return catalogId?.startsWith(EAR_ID_PREFIX) ?? false;
}

interface EarPack {
	frequencies: number[];
	ears: { id: string; values: number[] }[];
}

let pack: Promise<EarPack> | null = null;

/** The pack, fetched once. A failed fetch is tried again next time. */
function loadPack(): Promise<EarPack> {
	pack ??= fetch(PACK_URL).then((response) => {
		if (!response.ok) throw new Error(`the ear responses didn't load (${response.status})`);
		return response.json() as Promise<EarPack>;
	});
	pack.catch(() => (pack = null));
	return pack;
}

/** One ear as a curve, read the way a file would be. */
export async function earCurve(entry: CatalogEntry): Promise<LoadedCurve> {
	const { frequencies, ears } = await loadPack();
	const ear = ears.find((each) => each.id === entry.id);
	if (!ear) throw new Error(`${entry.name} isn't in the ear responses`);
	const text = frequencies.map((frequency, index) => `${frequency} ${ear.values[index]}`).join('\n');
	return curveFromTexts([{ name: entry.name, text }]);
}

/** Every ear on the display grid, and their average. Each ear's `measurement` is its place in
 *  `entries`, so a row can pick it out. */
export async function earsPreview(entries: CatalogEntry[]): Promise<AveragePreview> {
	const { frequencies, ears } = await loadPack();
	const valuesById = new Map(ears.map((ear) => [ear.id, ear.values]));
	const curves = entries.flatMap((entry, index) => {
		const values = valuesById.get(entry.id);
		if (!values) return [];
		// Drawn the way Raw draws an ear once it's added, so a row's curve doesn't jump.
		return [{ values: blankedOutside(resample(frequencies, values), frequencies), label: entry.name, measurement: index, product: null }];
	});
	return { curves, average: averageOf(curves.map(({ values }) => values)), of: plural(curves.length, 'ear') };
}
