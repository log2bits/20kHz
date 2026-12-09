// A measurement from the Measure tab, the sweeps averaged into one, and the curve it becomes in
// the library. Kept as the analysis gave it, on its own fine grid, and put on the display grid
// only to draw.

import type { MicCalibration, SweepResult } from '../core';
import type { LoadedCurve } from '../loading';

export type Speakers = 'left' | 'both' | 'right';

/** Distortion in the table is its average over this range, where speakers and mics are both
 *  at their best, so it says something about the speaker and little about the mic. */
export const DISTORTION_FROM_HZ = 200;
export const DISTORTION_TO_HZ = 5000;
/** A speaker's level is its average over the middle, like a meter would read pink noise. */
const LEVEL_FROM_HZ = 500;
const LEVEL_TO_HZ = 2000;
const PERCENT = 100;
/** Who measured a curve taken in the Measure tab, which tells it from a file in the library. */
export const MEASURED_BY_YOU = 'You';

export interface Measurement {
	id: string;
	name: string;
	takenAt: Date;
	speakers: Speakers;
	frequencies: number[];
	/** dB SPL when calibrated, else dBFS for a full-scale sweep. NaN where unmeasured. */
	response: number[];
	/** Total harmonic distortion as a percent. NaN where unmeasured. */
	distortion: number[];
	noiseDbfs: number;
	levelDbfs: number;
	splCalibrated: boolean;
	/** How many sweeps it averages, for an average. */
	averageOf: number | null;
	hidden: boolean;
}

const finite = (value: number | null): number => (value === null ? Number.NaN : value);

export function fromSweep(result: SweepResult, id: string, name: string, speakers: Speakers): Measurement {
	return {
		id,
		name,
		takenAt: new Date(),
		speakers,
		frequencies: result.frequencies,
		response: result.response.map(finite),
		distortion: result.distortion_percent.map(finite),
		noiseDbfs: result.noise_dbfs,
		levelDbfs: result.level_dbfs,
		splCalibrated: result.spl_calibrated,
		averageOf: null,
		hidden: false,
	};
}

/** The next name for a sweep of `speakers`, counting the ones before it, like "Seat 3" or
 *  "Left, seat 2". */
export function nextName(measurements: Measurement[], speakers: Speakers): string {
	const count = measurements.filter((measurement) => measurement.averageOf === null && measurement.speakers === speakers).length + 1;
	return speakers === 'both' ? `Seat ${count}` : `${speakers === 'left' ? 'Left' : 'Right'}, seat ${count}`;
}

function meanOver(frequencies: number[], values: number[], from: number, to: number): number {
	const inside = values.filter((value, index) => frequencies[index] >= from && frequencies[index] <= to && Number.isFinite(value));
	return inside.length ? inside.reduce((sum, value) => sum + value, 0) / inside.length : Number.NaN;
}

/** Its level through the middle, in its own units. */
export function middleLevel(measurement: Measurement): number {
	const powers = measurement.response.map((db) => 10 ** (db / 10));
	return 10 * Math.log10(meanOver(measurement.frequencies, powers, LEVEL_FROM_HZ, LEVEL_TO_HZ));
}

/** Its distortion as one number, the average percent over the range speakers do best. */
export function typicalDistortion(measurement: Measurement): number {
	return meanOver(measurement.frequencies, measurement.distortion, DISTORTION_FROM_HZ, DISTORTION_TO_HZ);
}

/** How far its signal sits over the noise, in dB. */
export function signalToNoise(measurement: Measurement): number {
	return measurement.levelDbfs - measurement.noiseDbfs;
}

/** The sweeps averaged in power, the way a room EQ should see several seats: a dip at one seat
 *  that the others don't have counts for little. All share one grid, since they come from the
 *  same analysis. */
export function averaged(measurements: Measurement[], id: string): Measurement {
	const [first] = measurements;
	const response = first.frequencies.map((_, index) => {
		const powers = measurements.map((measurement) => measurement.response[index]).filter(Number.isFinite).map((db) => 10 ** (db / 10));
		return powers.length === measurements.length ? 10 * Math.log10(powers.reduce((sum, power) => sum + power, 0) / powers.length) : Number.NaN;
	});
	const sweeps = measurements.reduce((sum, measurement) => sum + (measurement.averageOf ?? 1), 0);
	return {
		id,
		name: `Average of ${measurements.length}`,
		takenAt: new Date(),
		speakers: measurements.every((measurement) => measurement.speakers === first.speakers) ? first.speakers : 'both',
		frequencies: first.frequencies,
		response,
		distortion: response.map(() => Number.NaN),
		noiseDbfs: Math.max(...measurements.map((measurement) => measurement.noiseDbfs)),
		levelDbfs: Math.min(...measurements.map((measurement) => measurement.levelDbfs)),
		splCalibrated: measurements.every((measurement) => measurement.splCalibrated),
		averageOf: sweeps,
		hidden: false,
	};
}

/** The distortion drawn as a level on the same axis as the response, the way it's heard: so
 *  many dB under the sound. */
export function distortionLevel(measurement: Measurement): number[] {
	return measurement.response.map((db, index) => db + 20 * Math.log10(measurement.distortion[index] / PERCENT));
}

/** The measurement as a file would load, to go in the library. */
export function asLoadedCurve(measurement: Measurement, micName: string): LoadedCurve {
	const kept = measurement.frequencies.map((frequency, index) => [frequency, measurement.response[index]] as const).filter(([, db]) => Number.isFinite(db));
	return {
		curve: {
			frequencies: kept.map(([frequency]) => frequency),
			values: kept.map(([, db]) => db),
			meta: { name: measurement.name, rig: 'other', domain: 'raw', kind: 'over_ear', channel: 'average', coupling: '', source: `Measured with ${micName}`, measurer: MEASURED_BY_YOU, date: measurement.takenAt.toISOString().slice(0, 10) },
			history: [],
		},
		note: `Measured here with ${micName}`,
		warnings: [],
	};
}

/** The calibration's correction at `frequency`, read on log frequency and held at the ends. */
export function correctionAt(calibration: MicCalibration | null, frequency: number): number {
	if (!calibration || calibration.frequencies.length === 0) return 0;
	const { frequencies, values } = calibration;
	if (frequency <= frequencies[0]) return values[0];
	if (frequency >= frequencies[frequencies.length - 1]) return values[values.length - 1];
	let low = 0;
	let high = frequencies.length - 1;
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if (frequencies[middle] <= frequency) low = middle;
		else high = middle;
	}
	const share = Math.log(frequency / frequencies[low]) / Math.log(frequencies[high] / frequencies[low]);
	return values[low] + share * (values[high] - values[low]);
}
