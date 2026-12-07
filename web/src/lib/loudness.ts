// How loud pink noise sounds through a curve, for lining curves up by ear rather than at one
// frequency. It's the K-weighting from ITU-R BS.1770, the one behind LUFS: a high-pass that
// counts deep bass for less, and a shelf that counts the upper mids and treble for about 4 dB
// more, the way the head and ears do. Pink noise has the same power in every octave, so each
// point counts by the share of log frequency it covers. Powers add, so a loud peak counts for
// more than a dip of the same size.
//
// That shelf stands in for the head, so it's for compensated curves, which read like a neutral
// speaker. A raw curve was measured at the ear and already has the head and ear in it, so it
// only gets the high-pass.

type Domain = 'raw' | 'compensated';

/** BS.1770's two K-weighting biquads at 48 kHz, as b over a: the head's shelf, then the
 *  high-pass. */
const HEAD_SHELF = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, 0.73248077421585] };
const HIGH_PASS = { b: [1, -2, 1], a: [1, -1.99004745483398, 0.99007225036621] };
/** Which stages a curve gets, by whether the head is already in it. */
const WEIGHTING: Record<Domain, { b: number[]; a: number[] }[]> = { compensated: [HEAD_SHELF, HIGH_PASS], raw: [HIGH_PASS] };
const SAMPLE_RATE = 48000;

/** A biquad's power gain at `frequency`. */
function powerGain(b: number[], a: number[], frequency: number): number {
	const omega = (2 * Math.PI * frequency) / SAMPLE_RATE;
	const squaredMagnitude = (c: number[]) => {
		const real = c[0] + c[1] * Math.cos(omega) + c[2] * Math.cos(2 * omega);
		const imaginary = c[1] * Math.sin(omega) + c[2] * Math.sin(2 * omega);
		return real ** 2 + imaginary ** 2;
	};
	return squaredMagnitude(b) / squaredMagnitude(a);
}

/** The weighting's power gain at each frequency. */
function weighting(frequencies: readonly number[], domain: Domain): number[] {
	return frequencies.map((frequency) => WEIGHTING[domain].reduce((gain, { b, a }) => gain * powerGain(b, a, frequency), 1));
}

/** Each point's share of log frequency: half the gap to each neighbor. */
function logSpans(frequencies: readonly number[]): number[] {
	const logs = frequencies.map(Math.log);
	return logs.map((_, index) => (logs[Math.min(logs.length - 1, index + 1)] - logs[Math.max(0, index - 1)]) / 2);
}

const weightsByGrid: Record<Domain, WeakMap<readonly number[], number[]>> = { compensated: new WeakMap(), raw: new WeakMap() };

/** The weighting times each point's span, worked out once per grid. */
function pinkWeights(frequencies: readonly number[], domain: Domain): number[] {
	let weights = weightsByGrid[domain].get(frequencies);
	if (!weights) {
		const spans = logSpans(frequencies);
		weights = weighting(frequencies, domain).map((gain, index) => gain * spans[index]);
		weightsByGrid[domain].set(frequencies, weights);
	}
	return weights;
}

/** How loud pink noise sounds through `values` (dB on `frequencies`), in dB, against a flat
 *  curve, which is 0. Points that aren't numbers are left out. */
export function loudnessOf(values: readonly number[], frequencies: readonly number[], domain: Domain = 'compensated'): number {
	const weights = pinkWeights(frequencies, domain);
	let power = 0;
	let flatPower = 0;
	values.forEach((value, index) => {
		if (!Number.isFinite(value)) return;
		power += weights[index] * 10 ** (value / 10);
		flatPower += weights[index];
	});
	return flatPower > 0 ? 10 * Math.log10(power / flatPower) : 0;
}
