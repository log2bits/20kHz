// The kinds of error the EQ can allow for. Each is an SD in dB at every point on the display
// grid, and independent ones add as variances. Someone sure of their measurement but not of how
// their ears differ from the rig can count only the ears.

import { DISPLAY_GRID } from './curveMath';
import { MIN_VARIANCE_DB2 } from './responseEstimate';

export type ErrorKind = 'measurement' | 'unit' | 'goal' | 'ears';
export type ErrorKinds = Record<ErrorKind, boolean>;

export const EVERY_ERROR: ErrorKinds = { measurement: true, unit: true, goal: true, ears: true };

export const ERROR_LABELS: Record<ErrorKind, { label: string; help: string }> = {
	measurement: { label: 'Measurement', help: "How far the measurement may be from the headphone's real response, from how much sites disagree" },
	unit: { label: 'Your unit', help: 'How far one unit, worn your way, differs from the typical one' },
	goal: { label: 'Goal measurement', help: 'How far the headphone you match may be from its measurement' },
	ears: { label: 'Your ears', help: 'How far your ears move the response from the rig, from 1042 measured ears' },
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
