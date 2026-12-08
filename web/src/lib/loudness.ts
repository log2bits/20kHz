// How much louder an EQ makes things, so presets can be compared at the same loudness. Without
// that, the louder one tends to win.

import { chainResponseDb } from './biquad.ts';
import type { Filter } from './types';

const SAMPLE_RATE = 48000;
/** Music's energy and the ear's sensitivity both sit mostly in here. */
const FROM_HZ = 100;
const TO_HZ = 10000;
const POINTS = 64;

const FREQUENCIES = Array.from({ length: POINTS }, (_, index) => FROM_HZ * (TO_HZ / FROM_HZ) ** (index / (POINTS - 1)));

/** The EQ's change in loudness for pink noise, in dB: its power averaged over log frequency,
 *  so each octave counts the same, as it does for pink noise. */
export function loudnessChangeDb(filters: Filter[], preamp: number): number {
	const levels = chainResponseDb(filters, preamp, FREQUENCIES, SAMPLE_RATE);
	const meanPower = levels.reduce((sum, level) => sum + 10 ** (level / 10), 0) / levels.length;
	return 10 * Math.log10(meanPower);
}
