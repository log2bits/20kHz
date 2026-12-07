// Human ear responses, one group per kind of headphone. Over-ears get diffuse fields from HRTF
// databases, and in-ears get how one in-ear sounds at 25 people's eardrums against a KEMAR's.
// Each group's ears come in one file so the list can draw every ear at once, like a brand's
// products.

import type { AveragePreview } from './averages';
import type { CatalogEntry } from './catalog';
import type { DeviceKind } from './types';
import { averageOf, blankedOutside, resample } from './curveMath';
import { curveFromTexts, type LoadedCurve } from './loading';
import { plural } from './numberText';

/** Each kind's group of ears in the library, and the entry its + adds. */
export const EAR_GROUPS: Record<DeviceKind, { name: string; medianId: string }> = {
	over_ear: { name: 'Human Diffuse Fields', medianId: 'ear-median' },
	iem: { name: 'Human Ear Canals', medianId: 'canal-median' },
};
const PACKS_URL = `${import.meta.env.BASE_URL}catalog/ears/`;
const EAR_ID_PREFIXES = ['ear-', 'canal-'];

/** Whether a catalog id is an ear's. Ears are already leveled at 500 Hz to 1 kHz the way the DF
 *  page levels DFs, and only cover their own data's frequencies. */
export function isEarId(catalogId: string | null): boolean {
	return EAR_ID_PREFIXES.some((prefix) => catalogId?.startsWith(prefix));
}

interface EarPack {
	frequencies: number[];
	ears: { id: string; values: number[] }[];
}

const packs = new Map<string, Promise<EarPack>>();

/** An entry's pack, fetched once. A failed fetch is tried again next time. */
function loadPack(entry: CatalogEntry): Promise<EarPack> {
	const file = entry.earPack;
	if (!file) return Promise.reject(new Error(`${entry.name} isn't in an ear pack`));
	let pack = packs.get(file);
	if (!pack) {
		pack = fetch(PACKS_URL + file).then((response) => {
			if (!response.ok) throw new Error(`the ear responses didn't load (${response.status})`);
			return response.json() as Promise<EarPack>;
		});
		pack.catch(() => packs.delete(file));
		packs.set(file, pack);
	}
	return pack;
}

/** One ear as a curve, read the way a file would be. */
export async function earCurve(entry: CatalogEntry): Promise<LoadedCurve> {
	const { frequencies, ears } = await loadPack(entry);
	const ear = ears.find((each) => each.id === entry.id);
	if (!ear) throw new Error(`${entry.name} isn't in the ear responses`);
	const text = frequencies.map((frequency, index) => `${frequency} ${ear.values[index]}`).join('\n');
	return curveFromTexts([{ name: entry.name, text }]);
}

/** Every ear on the display grid, and their average. Each ear's `measurement` is its place in
 *  `entries`, which all come from one pack, so a row can pick it out. */
export async function earsPreview(entries: CatalogEntry[]): Promise<AveragePreview> {
	if (entries.length === 0) return { curves: [], average: [], of: plural(0, 'ear') };
	const { frequencies, ears } = await loadPack(entries[0]);
	const valuesById = new Map(ears.map((ear) => [ear.id, ear.values]));
	const curves = entries.flatMap((entry, index) => {
		const values = valuesById.get(entry.id);
		if (!values) return [];
		// Drawn the way Raw draws an ear once it's added, so a row's curve doesn't jump.
		return [{ values: blankedOutside(resample(frequencies, values), frequencies), label: entry.name, measurement: index, product: null }];
	});
	return { curves, average: averageOf(curves.map(({ values }) => values)), of: plural(curves.length, 'ear') };
}
