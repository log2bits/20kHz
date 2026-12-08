// Whether the graphs draw curves with ear-shift smoothing: averaged over how far listeners'
// ears move a headphone's peaks and dips, so a curve reads like most listeners hear it.
// It's drawn on every curve, targets and bounds too, in DF compensated space. It's only how
// lines are drawn. The EQ follows each curve's Approximate switch, and the scores and
// expressions keep the curves as they are. Raw has no kind of ear, so it always draws curves as
// measured. The choice is remembered in this browser.

import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { fillGaps } from './curveMath';
import type { DeviceKind } from './types';

/** Kept from when it was called the heard view, so the choice people made sticks. */
const STORAGE_KEY = '20khz-heard-view';

function stored(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) === 'on';
	} catch {
		return false;
	}
}

class EarShiftSmoothing {
	on = $state(stored());

	set(on: boolean): void {
		this.on = on;
		try {
			localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
		} catch {
			// Private windows can refuse storage. The choice just won't stick.
		}
	}
}

export const earShiftSmoothing = new EarShiftSmoothing();

/** A curve with ear-shift smoothing, kept per curve and kind, since the graphs ask again every frame. */
const heardCache = new WeakMap<number[], { kind: DeviceKind; heard: number[] }>();

/** `values`, a compensated curve on the display grid, as most `kind` listeners hear it. Points
 *  with no value stay empty. */
export function earShiftSmoothed(values: number[], kind: DeviceKind): number[] {
	const kept = heardCache.get(values);
	if (kept?.kind === kind) return kept.heard;
	const averaged = averagedOverShifts(fillGaps(values), EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
	const heard = averaged.map((value, point) => (Number.isFinite(values[point]) ? value : values[point]));
	heardCache.set(values, { kind, heard });
	return heard;
}
