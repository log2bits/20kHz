// How far listeners' ears move an over-ear headphone's peaks and dips in frequency, from 1042
// blocked-canal ears in 8 HRTF databases, each against its own database's median.
// tools/hrtf-spread/shifts.py makes the file. It starts at 500 Hz, and below that the shifts
// are too small to change anything.

import shiftsCsv from '../../../crates/eq-core/assets/tolerance/ear_shifts.csv?raw';
import { readColumns } from './assetCsv';
import { OCTAVES_PER_STEP, resample } from './curveMath';

const shifts = readColumns(shiftsCsv, ['frequency', 'shift_sd'], 'ear_shifts.csv');

/** How far one listener's ears move the response's features, as an SD in display grid steps.
 *  About 0.04 octaves at 500 Hz, growing to a third of an octave at 16 kHz. */
export const EAR_SHIFT_SD_STEPS: readonly number[] = resample(shifts.frequency, shifts.shift_sd).map((octaves) => octaves / OCTAVES_PER_STEP);

/** The ears' averaging continues a curve past the grid along its slope over this last octave. */
export const EDGE_FIT_STEPS = Math.round(1 / OCTAVES_PER_STEP);
