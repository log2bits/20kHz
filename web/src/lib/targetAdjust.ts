// Bass, tilt, treble and ear gain on top of a curve, with the same filters squig.link's graph
// tool uses, so its share links' numbers give the same target here.

export interface Adjustments {
	/** Low shelf at 105 Hz, in dB. */
	bass: number;
	/** dB per octave. */
	tilt: number;
	/** High shelf at 2.5 kHz, in dB. */
	treble: number;
	/** Peak at 2.75 kHz, in dB. */
	ear: number;
}

export const NO_ADJUSTMENTS: Adjustments = { bass: 0, tilt: 0, treble: 0, ear: 0 };

const SAMPLE_RATE = 48000;
const BASS = { frequency: 105, q: 0.707 };
const EAR = { frequency: 2750, q: 1 };
const TREBLE = { frequency: 2500, q: 0.42 };

type FilterKind = 'low_shelf' | 'peak' | 'high_shelf';

/** One RBJ cookbook biquad's level at `frequency`, in dB. */
function biquadDb(kind: FilterKind, center: number, q: number, gain: number, frequency: number): number {
	if (gain === 0) return 0;
	const amplitude = 10 ** (gain / 40);
	const omega = (2 * Math.PI * center) / SAMPLE_RATE;
	const alpha = Math.sin(omega) / (2 * q);
	const cosine = Math.cos(omega);
	const root = 2 * Math.sqrt(amplitude) * alpha;
	let b: [number, number, number];
	let a: [number, number, number];
	if (kind === 'peak') {
		b = [1 + alpha * amplitude, -2 * cosine, 1 - alpha * amplitude];
		a = [1 + alpha / amplitude, -2 * cosine, 1 - alpha / amplitude];
	} else if (kind === 'low_shelf') {
		b = [
			amplitude * (amplitude + 1 - (amplitude - 1) * cosine + root),
			2 * amplitude * (amplitude - 1 - (amplitude + 1) * cosine),
			amplitude * (amplitude + 1 - (amplitude - 1) * cosine - root),
		];
		a = [amplitude + 1 + (amplitude - 1) * cosine + root, -2 * (amplitude - 1 + (amplitude + 1) * cosine), amplitude + 1 + (amplitude - 1) * cosine - root];
	} else {
		b = [
			amplitude * (amplitude + 1 + (amplitude - 1) * cosine + root),
			-2 * amplitude * (amplitude - 1 + (amplitude + 1) * cosine),
			amplitude * (amplitude + 1 + (amplitude - 1) * cosine - root),
		];
		a = [amplitude + 1 - (amplitude - 1) * cosine + root, 2 * (amplitude - 1 - (amplitude + 1) * cosine), amplitude + 1 - (amplitude - 1) * cosine - root];
	}
	const phase = (2 * Math.PI * frequency) / SAMPLE_RATE;
	const squaredMagnitude = (coefficients: [number, number, number]) => {
		const real = coefficients[0] + coefficients[1] * Math.cos(phase) + coefficients[2] * Math.cos(2 * phase);
		const imaginary = -coefficients[1] * Math.sin(phase) - coefficients[2] * Math.sin(2 * phase);
		return real * real + imaginary * imaginary;
	};
	return 10 * Math.log10(squaredMagnitude(b) / squaredMagnitude(a));
}

export function hasAdjustments(adjustments: Adjustments): boolean {
	return Object.values(adjustments).some((value) => value !== 0);
}

/** What the adjustments add at each frequency, in dB. */
export function adjustmentCurve(adjustments: Adjustments, frequencies: number[]): number[] {
	return frequencies.map(
		(frequency) =>
			biquadDb('low_shelf', BASS.frequency, BASS.q, adjustments.bass, frequency) +
			biquadDb('peak', EAR.frequency, EAR.q, adjustments.ear, frequency) +
			biquadDb('high_shelf', TREBLE.frequency, TREBLE.q, adjustments.treble, frequency) +
			adjustments.tilt * Math.log2(frequency),
	);
}

/** Reads `bass`, `tilt`, `treble` and `ear` from a squig.link share link. */
export function adjustmentsFromLink(url: string): Adjustments | null {
	const parameters = new URL(url).searchParams;
	if (!['bass', 'tilt', 'treble', 'ear'].some((name) => parameters.has(name))) return null;
	const read = (name: string) => Number(parameters.get(name)) || 0;
	return { bass: read('bass'), tilt: read('tilt'), treble: read('treble'), ear: read('ear') };
}
