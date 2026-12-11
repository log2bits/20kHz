// A flat target: 0 dB everywhere once the DF comes off, so it lies flat on the graph. With the
// DF on, as As measured draws it, it's the reference rig's DF itself, the B&K 5128's.

import { DISPLAY_GRID } from './curveMath';
import type { CatalogEntry } from './catalog';
import type { Curve, DeviceKind } from './types';

const ENTRY_PREFIX = 'flat:';
const FLAT_KINDS: DeviceKind[] = ['over_ear', 'iem'];
export const FLAT_TARGET_NOTE = "Flat once the DF is off, which makes it the B&K 5128's DF itself.";

export function flatTargetEntries(): CatalogEntry[] {
	return FLAT_KINDS.map((kind) => ({ id: ENTRY_PREFIX + kind, kind: 'target', name: 'Flat', keywords: ['flat', 'neutral', '5128', 'df'], source: '20kHz', deviceKind: kind, rig: 'bk5128', flatTarget: true }));
}

/** The flat target before its DF goes on. */
export function flatCurve(kind: DeviceKind): Curve {
	return {
		frequencies: [...DISPLAY_GRID],
		values: DISPLAY_GRID.map(() => 0),
		meta: { name: 'Flat', rig: 'bk5128', domain: 'compensated', kind, channel: 'average', coupling: '', source: '20kHz', measurer: '', date: '' },
		history: [FLAT_TARGET_NOTE],
	};
}
