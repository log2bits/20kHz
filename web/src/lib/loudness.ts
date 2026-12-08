// How much louder an EQ makes things, so presets can be compared at the same loudness. Without
// that, the louder one tends to win. It's measured the way loudness meters measure it (LUFS):
// pink noise, K-weighted as in ITU-R BS.1770, over the whole audible range. K-weighting rolls
// off the deep bass and lifts the treble a few dB, roughly as the head and ears do.

import { chainResponseDb } from './biquad.ts';
import type { Filter } from './types';

const SAMPLE_RATE = 48000;
const FROM_HZ = 20;
const TO_HZ = 20000;
const POINTS = 128;

/** BS.1770's two K-weighting stages at 48 kHz: a high shelf, then a high-pass. */
const K_WEIGHTING = [
	{ b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, 0.73248077421585] },
	{ b: [1, -2, 1], a: [1, -1.99004745483398, 0.99007225036621] },
];

const FREQUENCIES = Array.from({ length: POINTS }, (_, index) => FROM_HZ * (TO_HZ / FROM_HZ) ** (index / (POINTS - 1)));

/** A biquad's power gain at `frequency`. */
function powerGain({ b, a }: { b: number[]; a: number[] }, frequency: number): number {
	const angle = (2 * Math.PI * frequency) / SAMPLE_RATE;
	const squaredMagnitude = (coefficients: number[]) => {
		const real = coefficients[0] + coefficients[1] * Math.cos(angle) + coefficients[2] * Math.cos(2 * angle);
		const imaginary = -coefficients[1] * Math.sin(angle) - coefficients[2] * Math.sin(2 * angle);
		return real * real + imaginary * imaginary;
	};
	return squaredMagnitude(b) / squaredMagnitude(a);
}

/** How much each point counts: pink noise has the same power per point on a log axis, and the
 *  K-weighting scales it. */
const WEIGHTS = FREQUENCIES.map((frequency) => K_WEIGHTING.reduce((product, stage) => product * powerGain(stage, frequency), 1));
const TOTAL_WEIGHT = WEIGHTS.reduce((sum, weight) => sum + weight, 0);

/** The EQ's change in loudness for pink noise, in dB, K-weighted. */
export function loudnessChangeDb(filters: Filter[], preamp: number): number {
	const levels = chainResponseDb(filters, preamp, FREQUENCIES, SAMPLE_RATE);
	const weightedPower = levels.reduce((sum, level, point) => sum + WEIGHTS[point] * 10 ** (level / 10), 0);
	return 10 * Math.log10(weightedPower / TOTAL_WEIGHT);
}
