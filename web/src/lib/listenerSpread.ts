// How listeners' ears change what an over-ear headphone sounds like, from 1042 blocked-canal
// ears in 8 HRTF databases, each against its own database's median, since the databases differ
// by up to 4 dB from how each lab measured. tools/hrtf-spread makes both files. They start at
// 500 Hz, where the ears were leveled, so below that the 500 Hz values hold, and they're small
// there.

import spreadCsv from '../../../crates/eq-core/assets/tolerance/hrtf_spread.csv?raw';
import shiftsCsv from '../../../crates/eq-core/assets/tolerance/ear_shifts.csv?raw';
import { readColumns } from './assetCsv';
import { OCTAVES_PER_STEP, resample } from './curveMath';

const spread = readColumns(spreadCsv, ['frequency', 'sd'], 'hrtf_spread.csv');
const shifts = readColumns(shiftsCsv, ['frequency', 'shift_sd'], 'ear_shifts.csv');

/** How much one listener's ears move the response from the rig's, as an SD in dB on the
 *  display grid. */
export const LISTENER_SD: readonly number[] = resample(spread.frequency, spread.sd);

/** How far one listener's ears move the response's peaks and dips in frequency, as an SD in
 *  display grid steps. About 0.04 octaves at 500 Hz, growing to a third of an octave at 16 kHz. */
export const EAR_SHIFT_SD_STEPS: readonly number[] = resample(shifts.frequency, shifts.shift_sd).map((octaves) => octaves / OCTAVES_PER_STEP);
