// Targets for speakers in a room, made from simple shapes rather than anyone's data: flat, a
// steady downward tilt, and a tilt with a bass lift. Measured at the listening seat, speakers
// that sound neutral slope down toward the treble, since the room adds bass and the treble
// gets absorbed. These go in the search for Speakers.

import { DISPLAY_GRID } from './curveMath';
import type { CatalogEntry } from './catalog';
import type { Curve } from './types';

export interface RoomTarget {
	id: string;
	name: string;
	note: string;
	/** dB at a frequency. */
	shape: (frequency: number) => number;
}

const PIVOT_HZ = 1000;
/** A low shelf's middle, and how wide it is in octaves. */
const BASS_SHELF_HZ = 120;
const BASS_SHELF_WIDTH_OCTAVES = 1.2;

/** dB per octave around 1 kHz, positive above it when `perOctave` is positive. */
const tilt = (perOctave: number) => (frequency: number) => perOctave * Math.log2(frequency / PIVOT_HZ);
/** A smooth step up of `gain` dB below `BASS_SHELF_HZ`. */
const bassShelf = (gain: number) => (frequency: number) => gain / (1 + 2 ** ((Math.log2(frequency / BASS_SHELF_HZ) * 4) / BASS_SHELF_WIDTH_OCTAVES));

export const ROOM_TARGETS: RoomTarget[] = [
	{ id: 'flat', name: 'Flat room target', note: 'The same level everywhere. Closest to how speakers measure up close.', shape: () => 0 },
	{ id: 'tilt', name: 'Tilted room target', note: 'Falls 0.8 dB an octave, about how neutral speakers measure at the seat.', shape: tilt(-0.8) },
	{
		id: 'warm',
		name: 'Warm room target',
		note: 'The tilted target with 4 dB more bass, for a fuller sound.',
		shape: (frequency) => tilt(-0.8)(frequency) + bassShelf(4)(frequency),
	},
];

const ENTRY_PREFIX = 'room:';

/** The room targets as search entries. */
export function roomTargetEntries(): CatalogEntry[] {
	return ROOM_TARGETS.map((target) => ({ id: ENTRY_PREFIX + target.id, kind: 'target', name: target.name, keywords: ['speaker', 'room'], source: '20kHz', roomTarget: target.id }));
}

export function roomTargetCurve(id: string): { curve: Curve; note: string } {
	const target = ROOM_TARGETS.find((each) => each.id === id);
	if (!target) throw new Error(`There's no room target called ${id}`);
	return {
		note: target.note,
		curve: {
			frequencies: [...DISPLAY_GRID],
			values: DISPLAY_GRID.map(target.shape),
			meta: { name: target.name, rig: 'other', domain: 'raw', kind: 'over_ear', channel: 'average', coupling: '', source: '20kHz', measurer: '', date: '' },
			history: [target.note],
		},
	};
}
