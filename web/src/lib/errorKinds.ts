// The kinds of error the EQ can allow for. Each is an SD in dB at every point on the display
// grid, and independent ones add as variances. Which ones count comes from a few yes or no
// answers about the curve, things the data can't tell. Someone who measured their own pair on a
// dummy head counts only the ears.

import { DISPLAY_GRID } from './curveMath';
import { MIN_VARIANCE_DB2 } from './responseEstimate';

export type ErrorKind = 'measurement' | 'unit' | 'goal' | 'ears';
export type ErrorKinds = Record<ErrorKind, boolean>;

/** What only the user knows about a curve. */
export interface CurveAnswers {
	/** A measurement of the listener's own pair. */
	ownPair: boolean;
	/** Measured in the listener's own ears, like with in-ear mics. */
	ownEars: boolean;
	/** For an upload, how many sites it averages. The database knows its own. */
	sites: number;
}

export const NO_ANSWERS: CurveAnswers = { ownPair: false, ownEars: false, sites: 1 };

/** A measurement of your own pair is that pair, so neither the curve nor the pair is in doubt.
 *  One in your own ears already has them in it. */
export function countedFor(answers: CurveAnswers): ErrorKinds {
	return { measurement: !answers.ownPair, unit: !answers.ownPair, goal: true, ears: !answers.ownEars };
}

export const ERROR_LABELS: Record<ErrorKind, { label: string; help: string }> = {
	measurement: { label: 'The curve', help: 'Whether the curve is right about this model. Measurements from different sites disagree, so a curve from one or two of them could be off. More sites make it surer.' },
	unit: { label: 'Your pair', help: 'Whether your own pair, worn your way, matches the typical pair. Pairs differ a little, and so do pads and how they sit.' },
	goal: { label: "The goal's curve", help: "Whether the curve of the headphone you're matching is right about that model, for the same reason as The curve." },
	ears: { label: 'Your ears', help: "Whether your ears hear it like the rig's ear. Heads and pinnas differ, mostly in the treble. Bigger ears move a headphone's peaks lower, so when this counts, the EQ fits the curve as most people hear it, with sharp treble peaks spread out. From 1042 measured ears." },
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
