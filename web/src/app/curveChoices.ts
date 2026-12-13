// The menus a curve's settings share, in its popover and in the nodes inspector.

import { PSYCHOACOUSTIC, type Smoothing } from '../lib/curveMath';
import { NO_COMPENSATION, SMOOTHING_CHOICES } from '../lib/library.svelte';
import type { NamedCurve } from '../lib/types';

export function smoothingLabel(smoothing: Smoothing): string {
	if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
	return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
}

export const SMOOTHING_MENU = SMOOTHING_CHOICES.map((smoothing) => ({ value: String(smoothing), label: smoothingLabel(smoothing) }));

/** Reads a smoothing menu value back. */
export function smoothingOf(value: string): Smoothing {
	return value === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(value);
}

/** The DFs to pick from, and `current` from the whole list when it isn't one of them, so a
 *  curve keeps showing the DF it has. */
export function withCurrent(pickable: NamedCurve[], all: NamedCurve[], current: string): NamedCurve[] {
	return pickable.some((compensation) => compensation.id === current) ? pickable : [...pickable, ...all.filter((compensation) => compensation.id === current)];
}

export function dfMenu(compensations: NamedCurve[]) {
	return [{ value: NO_COMPENSATION, label: 'None' }, ...compensations.map((compensation) => ({ value: compensation.id, label: compensation.name }))];
}
