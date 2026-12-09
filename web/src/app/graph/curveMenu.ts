// The right-click menu for a curve, the same on its key row, its line and its row in the table.

import type { ContextGroups } from '../ui/contextMenu.svelte';
import { curveText } from '../../lib/curveExport';
import { saveText } from '../../lib/imageExport';
import type { Display, Library, LibraryItem } from '../../lib/library.svelte';

const DISPLAYS: { value: Display; label: string }[] = [
	{ value: 'solid', label: 'Normal' },
	{ value: 'faint', label: 'Faint' },
	{ value: 'hidden', label: 'Hidden' },
];

/** Saves a curve as drawn, as a text file. */
export function downloadCurve(library: Library, item: LibraryItem): void {
	const drawn = library.drawn.get(item.id);
	if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
}

export function curveMenu(library: Library, item: LibraryItem, openSettings: () => void): ContextGroups {
	const drawn = library.drawn.get(item.id);
	const isLine = item.kind !== 'bounds';
	return [
		[{ label: 'Settings', run: openSettings }],
		DISPLAYS.map(({ value, label }) => ({ label, checked: item.display === value, run: () => library.change(item.id, { display: value }) })),
		isLine
			? [
					{ label: 'Others relative to this', checked: library.flatId === item.id, run: () => library.toggleFlat(item.id) },
					{ label: 'EQ this', checked: library.eq.measurementId === item.id, run: () => library.setEq({ measurementId: item.id }) },
					{ label: 'Use as the EQ target', checked: library.eq.targetId === item.id, run: () => library.setEq({ targetId: item.id }) },
				]
			: [],
		[{ label: 'Download as .txt', disabled: !drawn || !!drawn.error, run: () => downloadCurve(library, item) }],
		[{ label: 'Remove', danger: true, run: () => library.remove(item.id) }],
	];
}
