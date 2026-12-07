// The kinds of error the EQ can allow for. Each is an SD in dB at every point on the display
// grid, and independent ones add as variances. Someone sure of their measurement but not of how
// their ears differ from the rig can count only the ears.

import { DISPLAY_GRID } from './curveMath';
import { MIN_VARIANCE_DB2 } from './responseEstimate';

export type ErrorKind = 'measurement' | 'unit' | 'goal' | 'ears';
export type ErrorKinds = Record<ErrorKind, boolean>;

export const EVERY_ERROR: ErrorKinds = { measurement: true, unit: true, goal: true, ears: true };

export const ERROR_LABELS: Record<ErrorKind, { label: string; help: string }> = {
	measurement: { label: 'The curve', help: 'Whether the curve is right about this model. Measurements from different sites disagree, so a curve from one or two of them could be off. More sites make it surer.' },
	unit: { label: 'Your pair', help: 'Whether your own pair, worn your way, matches the typical pair. Pairs differ a little, and so do pads and how they sit.' },
	goal: { label: "The goal's curve", help: "Whether the curve of the headphone you're matching is right about that model, for the same reason as The curve." },
	ears: { label: 'Your ears', help: "Whether your ears hear it like the rig's ear. Heads and pinnas differ, mostly in the treble. From 1042 measured ears." },
};

export interface ErrorPart {
	kind: ErrorKind;
	sd: readonly number[];
}

/** The counted parts added as variances, with a floor so the solver can divide by it. */
export function combinedSd(parts: ErrorPart[], counted: ErrorKinds): number[] {
	const used = parts.filter((part) => counted[part.kind]);
	return DISPLAY_GRID.map((_, point) => Math.sqrt(Math.max(MIN_VARIANCE_DB2, used.reduce((sum, part) => sum + part.sd[point] ** 2, 0))));
}
