// What happened to the curves on a graph between their raw data and the lines drawn, one
// short line per step, for the faint note on the plot. Steps only some curves take name them.

import { smoothingLabel } from '../curveChoices';
import { hasAdjustments } from '../../lib/targetAdjust';
import type { Library, LibraryItem } from '../../lib/library.svelte';
import type { DeviceKind } from '../../lib/types';

/** Smoothing over how far each listener's ears move a feature, measured per kind. */
const EAR_SHIFT_NOTES: Record<DeviceKind, string> = {
	over_ear: 'Ear-shift smoothing, over-ear',
	iem: 'Ear-shift smoothing, in-ear',
};

/** Lists names in plain English: "a", "a and b", "a, b and c". */
function listed(names: string[]): string {
	return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Says which curves take a step when only some do: a lone curve by name, more by count, so
 *  the line stays short. The table says which. */
function whichOf(taking: LibraryItem[], all: LibraryItem[]): string {
	if (taking.length === all.length) return '';
	return taking.length === 1 ? ` for ${taking[0].name}` : ` for ${taking.length} of ${all.length} curves`;
}

/** `items` are the curves drawn. `earKind` is whose ears lines are averaged over, or null when
 *  they're drawn as measured. */
export function drawingNotes(library: Library, items: LibraryItem[], earKind: DeviceKind | null, raw: boolean): string[] {
	if (items.length === 0) return [];
	const notes: string[] = [];

	if (raw) notes.push('No DF taken off');
	else {
		const compensated = items.filter((item) => library.dfNameOf(item) !== null);
		const readsLike5128 = (item: LibraryItem) => {
			const kind = library.kindOf(item);
			return library.isConverted(item) || (kind !== null && item.df === library.referenceDfOf(kind));
		};
		const converted = compensated.filter(readsLike5128);
		if (converted.length > 0) notes.push(`Reads like DF compensated B&K 5128${whichOf(converted, compensated)}`);
		else if (compensated.length > 0) notes.push('DF compensated');
	}

	const adjusted = items.filter((item) => hasAdjustments(item.adjust));
	if (adjusted.length > 0) notes.push(`Bass, tilt or treble adjusted${whichOf(adjusted, items)}`);

	const smoothed = items.filter((item) => item.smoothing !== 0);
	const smoothings = [...new Set(smoothed.map((item) => smoothingLabel(item.smoothing)))];
	if (smoothings.length > 0) notes.push(`${listed(smoothings)} smoothing${smoothings.length > 1 ? '' : whichOf(smoothed, items)}`);

	const leveled = items.filter((item) => item.leveled);
	if (leveled.length > 0) notes.push(`Median level set to 0 dB${whichOf(leveled, items)}`);

	const heard = earKind ? items.filter((item) => item.kind !== 'bounds' && item.answers.accountsForEars) : [];
	if (earKind && heard.length > 0) notes.push(`${EAR_SHIFT_NOTES[earKind]}${whichOf(heard, items.filter((item) => item.kind !== 'bounds'))}`);

	const flat = library.find(library.flatId);
	if (flat) notes.push(`Drawn against ${flat.name}`);
	return notes;
}
