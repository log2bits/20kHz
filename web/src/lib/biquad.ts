// RBJ cookbook biquads, the same math the solver uses. The graphs, the target adjustments and
// the audio all get their filters from here, so what's drawn is what's heard.

import type { Filter, FilterType } from './types';

/** b0, b1, b2, a1, a2, divided through by a0. */
export type Coefficients = [number, number, number, number, number];

const PASS_THROUGH: Coefficients = [1, 0, 0, 0, 0];

export function coefficientsOf({ type, frequency, gain, q }: Pick<Filter, 'type' | 'frequency' | 'gain' | 'q'>, sampleRate: number): Coefficients {
	const passes = type === 'low_pass' || type === 'high_pass';
	if ((!passes && gain === 0) || frequency <= 0 || frequency >= sampleRate / 2) return PASS_THROUGH;
	const amplitude = 10 ** (gain / 40);
	const omega = (2 * Math.PI * frequency) / sampleRate;
	const alpha = Math.sin(omega) / (2 * q);
	const cosine = Math.cos(omega);
	const root = 2 * Math.sqrt(amplitude) * alpha;
	const [b, a] = rawCoefficients(type, amplitude, alpha, cosine, root);
	return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}

type Triple = [number, number, number];

function rawCoefficients(type: FilterType, amplitude: number, alpha: number, cosine: number, root: number): [Triple, Triple] {
	switch (type) {
		case 'peak':
			return [
				[1 + alpha * amplitude, -2 * cosine, 1 - alpha * amplitude],
				[1 + alpha / amplitude, -2 * cosine, 1 - alpha / amplitude],
			];
		case 'low_shelf':
			return [
				[amplitude * (amplitude + 1 - (amplitude - 1) * cosine + root), 2 * amplitude * (amplitude - 1 - (amplitude + 1) * cosine), amplitude * (amplitude + 1 - (amplitude - 1) * cosine - root)],
				[amplitude + 1 + (amplitude - 1) * cosine + root, -2 * (amplitude - 1 + (amplitude + 1) * cosine), amplitude + 1 + (amplitude - 1) * cosine - root],
			];
		case 'high_shelf':
			return [
				[amplitude * (amplitude + 1 + (amplitude - 1) * cosine + root), -2 * amplitude * (amplitude - 1 + (amplitude + 1) * cosine), amplitude * (amplitude + 1 + (amplitude - 1) * cosine - root)],
				[amplitude + 1 - (amplitude - 1) * cosine + root, 2 * (amplitude - 1 - (amplitude + 1) * cosine), amplitude + 1 - (amplitude - 1) * cosine - root],
			];
		case 'low_pass':
			return [
				[(1 - cosine) / 2, 1 - cosine, (1 - cosine) / 2],
				[1 + alpha, -2 * cosine, 1 - alpha],
			];
		case 'high_pass':
			return [
				[(1 + cosine) / 2, -(1 + cosine), (1 + cosine) / 2],
				[1 + alpha, -2 * cosine, 1 - alpha],
			];
	}
}

/** One biquad's level at `frequency`, in dB. */
export function responseDb([b0, b1, b2, a1, a2]: Coefficients, frequency: number, sampleRate: number): number {
	const phase = (2 * Math.PI * frequency) / sampleRate;
	const squaredMagnitude = (zero: number, one: number, two: number) => {
		const real = zero + one * Math.cos(phase) + two * Math.cos(2 * phase);
		const imaginary = -one * Math.sin(phase) - two * Math.sin(2 * phase);
		return real * real + imaginary * imaginary;
	};
	return 10 * Math.log10(squaredMagnitude(b0, b1, b2) / squaredMagnitude(1, a1, a2));
}

/** A chain of filters' level at each frequency, in dB, with `preamp` added. */
export function chainResponseDb(filters: Filter[], preamp: number, frequencies: readonly number[], sampleRate: number): number[] {
	const chain = filters.map((filter) => coefficientsOf(filter, sampleRate));
	return frequencies.map((frequency) => preamp + chain.reduce((sum, coefficients) => sum + responseDb(coefficients, frequency, sampleRate), 0));
}
