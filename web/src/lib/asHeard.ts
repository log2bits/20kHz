// A curve as most listeners hear it: averaged over how far ears move its peaks and dips, then
// smoothed to the ear's own resolution. Approximate fits curves this way, and ear-shift
// smoothing draws them this way.

import { averagedOverShifts } from './earShifts';
import { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } from './earShiftTable';
import { erbSmoothed } from './erbSmoothing';
import { DISPLAY_GRID } from './curveMath';
import type { HeadphoneKind } from './types';

/** `values`, a compensated curve on the display grid with no empty points, as `kind` listeners hear it. */
export function asHeard(values: number[], kind: HeadphoneKind): number[] {
	return erbSmoothed(averagedOverShifts(values, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS), DISPLAY_GRID);
}
