// Whether the graphs draw curves with ear-shift smoothing: averaged over how far listeners'
// ears move a headphone's peaks and dips and smoothed by 1 ERB, so a curve reads like most
// listeners hear it.
// It's drawn on every curve, targets and bounds too, in DF compensated space. It's only how
// lines are drawn. The EQ follows each curve's Approximate switch, and the scores and
// expressions keep the curves as they are. A stats card's tone always has it, switch or not,
// so how a product sounds doesn't change with how lines are drawn. Speakers have no kind of
// ear, so they always draw curves as measured.

import { asHeard } from './asHeard';
import { fillGaps } from './curveMath';
import type { HeadphoneKind } from './types';


class EarShiftSmoothing {
	on = $state(true);

	set(on: boolean): void {
		this.on = on;
	}
}

export const earShiftSmoothing = new EarShiftSmoothing();

/** A curve with ear-shift smoothing, kept per curve and kind, since the graphs ask again every frame. */
const heardCache = new WeakMap<number[], { kind: HeadphoneKind; heard: number[] }>();

/** `values`, a compensated curve on the display grid, as most `kind` listeners hear it. Points
 *  with no value stay empty. */
export function earShiftSmoothed(values: number[], kind: HeadphoneKind): number[] {
	const kept = heardCache.get(values);
	if (kept?.kind === kind) return kept.heard;
	const heard = asHeard(fillGaps(values), kind).map((value, point) => (Number.isFinite(values[point]) ? value : values[point]));
	heardCache.set(values, { kind, heard });
	return heard;
}
