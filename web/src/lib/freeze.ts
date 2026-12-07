// An expression set in stone: a plain curve of what it draws right now. It no longer follows
// the curves it was made from, so they can go.

import { DISPLAY_GRID, fillGaps } from './curveMath';
import { NO_COMPENSATION, type CurveItem, type DrawnItem, type ExpressionItem } from './library.svelte';
import { NO_ADJUSTMENTS } from './targetAdjust';
import type { DeviceKind } from './types';

const NO_SMOOTHING = 0;

/** The expression as a curve with its drawn values, keeping its tag, name and look. Its
 *  smoothing, leveling and adjustments are already in the values, so they're set back to none. */
export function frozen(item: ExpressionItem, drawn: DrawnItem, kind: DeviceKind, raw: boolean): CurveItem {
	const { expression, ...common } = item;
	const note = `Fixed from ${expression}`;
	return {
		...common,
		kind: 'curve',
		// The values are already as drawn, so there's no DF to take off.
		df: NO_COMPENSATION,
		customDf: null,
		smoothing: NO_SMOOTHING,
		leveled: false,
		adjust: NO_ADJUSTMENTS,
		source: {
			curve: {
				frequencies: [...DISPLAY_GRID],
				values: fillGaps(drawn.values),
				meta: { name: item.name, rig: 'other', domain: raw ? 'raw' : 'compensated', kind, channel: 'average', coupling: '', source: note, measurer: '', date: '' },
				history: [note],
			},
			note,
			warnings: [],
		},
	};
}
