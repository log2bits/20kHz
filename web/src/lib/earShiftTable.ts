// How far listeners' ears move a headphone's peaks and dips in frequency, per kind. For
// over-ears, from an HD 650, HD 580 and HD 800S measured on 648 people, refit up to 10 times,
// each against the median on the same headphone, made by tools/hptf-spread/shifts.py. For
// in-ears, from the Hearpiece database: one in-ear in 25 people's ears, reinserted up to 5
// times, made by tools/iem-spread/shifts.py. Each table's first and last values hold past its ends.

import overEarCsv from '../../../crates/eq-core/assets/tolerance/ear_shifts.csv?raw';
import inEarCsv from '../../../crates/eq-core/assets/tolerance/iem_ear_shifts.csv?raw';
import { readColumns } from './assetCsv';
import { OCTAVES_PER_STEP, resample } from './curveMath';
import type { HeadphoneKind } from './types';

function shiftSdSteps(csv: string, file: string): readonly number[] {
	const shifts = readColumns(csv, ['frequency', 'shift_sd'], file);
	return resample(shifts.frequency, shifts.shift_sd).map((octaves) => octaves / OCTAVES_PER_STEP);
}

/** How far one listener's ears move the response's features, as an SD in display grid steps.
 *  For over-ears, none up to 1 kHz, then 0.08 to 0.18 octaves from 2 to 16 kHz. For
 *  in-ears, under 0.08 octaves up to 6 kHz, then 0.12 to 0.19 octaves in the treble, where the
 *  canal past the tip sets the resonances. */
export const EAR_SHIFT_SD_STEPS: Record<HeadphoneKind, readonly number[]> = {
	over_ear: shiftSdSteps(overEarCsv, 'ear_shifts.csv'),
	iem: shiftSdSteps(inEarCsv, 'iem_ear_shifts.csv'),
};

/** The ears' averaging continues a curve past the grid along its slope over this last octave. */
export const EDGE_FIT_STEPS = Math.round(1 / OCTAVES_PER_STEP);
