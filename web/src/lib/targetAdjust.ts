// Bass, tilt, treble and ear gain on top of a curve, with the same filters squig.link's graph
// tool uses, so its share links' numbers give the same target here.

import { coefficientsOf, responseDb } from './biquad.ts';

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

function biquadDb(type: FilterKind, frequency: number, q: number, gain: number, at: number): number {
	return responseDb(coefficientsOf({ type, frequency, gain, q }, SAMPLE_RATE), at, SAMPLE_RATE);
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
