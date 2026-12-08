// Typing a filter's frequency, gain and Q, shared by the filter lists and the popover on the
// graph, and each type's label and icon.

import type { Studio } from './studio.svelte';
import type { Filter } from './types';

export type FilterField = 'frequency' | 'gain' | 'q';

export const TYPE_LABELS: Record<Filter['type'], string> = {
	peak: 'Peak',
	low_shelf: 'Low shelf',
	high_shelf: 'High shelf',
	low_pass: 'Low pass',
	high_pass: 'High pass',
};
export const gainText = (gain: number) => (Math.round(gain * 10) / 10 || 0).toFixed(1);
export const frequencyText = (frequency: number) => frequency.toFixed(0);
export const qText = (q: number) => q.toFixed(2);

/** A typed value. Frequency and Q must be above 0, and gain can't boost on a cuts-only EQ. */
export function editFilter(studio: Studio, slot: number, field: FilterField, text: string): void {
	const value = Number(text);
	const current = studio.shown?.filters[slot];
	if (!current || !Number.isFinite(value) || (field !== 'gain' && value <= 0)) return;
	const allowed = field === 'gain' && studio.cutsOnly ? Math.min(value, 0) : value;
	studio.setFilter(slot, { frequency: current.frequency, gain: current.gain, q: current.q, [field]: allowed });
}

/** Each type's shape, drawn in an 18 by 12 box. */
export const TYPE_ICONS: Record<Filter['type'], string> = {
	peak: 'M1 9H5C7 9 7.5 2 9 2S11 9 13 9H17',
	low_shelf: 'M1 3H5C7.5 3 8.5 9 11 9H17',
	high_shelf: 'M1 9H7C9.5 9 10.5 3 13 3H17',
	low_pass: 'M1 4H10C13 4 14 8 17 11',
	high_pass: 'M1 11C4 8 5 4 8 4H17',
};
