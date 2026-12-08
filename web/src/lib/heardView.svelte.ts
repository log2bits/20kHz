// Whether the graphs draw every curve as most listeners hear it, or as the rig measured it.
// It's only how lines are drawn. The EQ, the scores and expressions keep the curves as they
// are, and bounds stay as they are, since the scores judge heard curves against them. Raw has
// no kind of ear, so it always draws curves as measured. The choice is remembered in this
// browser.

import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { fillGaps } from './curveMath';
import type { DeviceKind } from './types';

const STORAGE_KEY = 'eq-studio-heard-view';

function stored(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) === 'on';
	} catch {
		return false;
	}
}

class HeardView {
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

export const heardView = new HeardView();

/** A curve's heard version, kept per curve and kind, since the graphs ask again every frame. */
const heardCache = new WeakMap<number[], { kind: DeviceKind; heard: number[] }>();

/** `values`, a compensated curve on the display grid, as most `kind` listeners hear it. Points
 *  with no value stay empty. */
export function asHeard(values: number[], kind: DeviceKind): number[] {
	const kept = heardCache.get(values);
	if (kept?.kind === kind) return kept.heard;
	const averaged = averagedOverShifts(fillGaps(values), EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
	const heard = averaged.map((value, point) => (Number.isFinite(values[point]) ? value : values[point]));
	heardCache.set(values, { kind, heard });
	return heard;
}
