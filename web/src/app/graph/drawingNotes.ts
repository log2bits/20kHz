// What happened to the curves on a graph between their raw data and the lines drawn, one
// short line per step, for the faint note on the plot. Steps only some curves take name them.

import { smoothingLabel } from '../curveChoices';
import { hasAdjustments } from '../../lib/targetAdjust';
import type { Library, LibraryItem } from '../../lib/library.svelte';
import type { DeviceKind } from '../../lib/types';

const EARS_NOTES: Record<DeviceKind, string> = {
	over_ear: "Averaged over 648 people's ears",
	iem: 'Averaged over ear canals and fit',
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
		const dfNames = new Set(items.map((item) => library.dfNameOf(item)).filter((name) => name !== null));
		if (dfNames.size === 1) notes.push(`${[...dfNames][0]} DF taken off`);
		if (dfNames.size > 1) notes.push(`${dfNames.size} different DFs taken off`);
		const convertible = items.filter((item) => library.conversionOf(item) !== null);
		const converted = convertible.filter((item) => library.isConverted(item));
		if (converted.length > 0) notes.push(`Converted to read like a B&K 5128${whichOf(converted, convertible)}`);
	}

	const adjusted = items.filter((item) => hasAdjustments(item.adjust));
	if (adjusted.length > 0) notes.push(`Bass, tilt or treble adjusted${whichOf(adjusted, items)}`);

	const smoothed = items.filter((item) => item.smoothing !== 0);
	const smoothings = [...new Set(smoothed.map((item) => smoothingLabel(item.smoothing)))];
	if (smoothings.length > 0) notes.push(`${listed(smoothings)} smoothing${smoothings.length > 1 ? '' : whichOf(smoothed, items)}`);

	const leveled = items.filter((item) => item.leveled);
	if (leveled.length > 0) notes.push(`Median level set to 0 dB${whichOf(leveled, items)}`);

	const heard = earKind ? items.filter((item) => item.kind !== 'bounds' && item.answers.accountsForEars) : [];
	if (earKind && heard.length > 0) notes.push(`${EARS_NOTES[earKind]}${whichOf(heard, items.filter((item) => item.kind !== 'bounds'))}`);

	const flat = library.find(library.flatId);
	if (flat) notes.push(`Drawn against ${flat.name}`);
	return notes;
}
