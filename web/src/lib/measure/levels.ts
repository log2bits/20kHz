// Levels from an AnalyserNode's spectrum, which gives dB per FFT bin of a Blackman-windowed
// frame. The window spreads a tone's power over a few bins and takes some of noise's, so adding
// bin powers up and scaling by the window's mean square gives the real power of whatever's in
// a band, tone or noise. That's what the RTA draws and what the sound level meter weights.

/** The mean of the Blackman window squared, which the analyser uses. */
const BLACKMAN_MEAN_SQUARE = 0.3046;
/** The analyser's bins cover one side of the spectrum, so each holds half of a real signal's
 *  power at its frequency. */
const ONE_SIDED = 2;
const A_WEIGHTING_AT_1K_DB = 2.0;
const C_WEIGHTING_AT_1K_DB = 0.062;

export type Weighting = 'A' | 'C' | 'Z';

const powerOf = (db: number) => 10 ** (db / 10);
const dbOf = (power: number) => 10 * Math.log10(Math.max(power, Number.MIN_VALUE));

/** The bins' power, scaled so adding up any of them gives the power in those frequencies. */
export function binPowers(binsDb: Float32Array): Float64Array {
	const powers = new Float64Array(binsDb.length);
	for (let bin = 0; bin < binsDb.length; bin++) powers[bin] = Number.isFinite(binsDb[bin]) ? (ONE_SIDED * powerOf(binsDb[bin])) / BLACKMAN_MEAN_SQUARE : 0;
	return powers;
}

/** The RMS level in dBFS of each band `1/fraction` octave wide around `frequencies`, from bin
 *  powers `binHz` apart. A band too narrow to hold a bin takes the nearest one's power, scaled
 *  to the band's width. */
export function bandLevels(powers: Float64Array, binHz: number, frequencies: readonly number[], fraction: number): number[] {
	const halfWidth = 2 ** (1 / (2 * fraction));
	return frequencies.map((frequency) => {
		const first = Math.max(1, Math.ceil(frequency / halfWidth / binHz));
		const last = Math.min(powers.length - 1, Math.floor((frequency * halfWidth) / binHz));
		if (first <= last) {
			let sum = 0;
			for (let bin = first; bin <= last; bin++) sum += powers[bin];
			return dbOf(sum);
		}
		const nearest = Math.min(powers.length - 1, Math.max(1, Math.round(frequency / binHz)));
		const bandHz = frequency * (halfWidth - 1 / halfWidth);
		return dbOf((powers[nearest] * bandHz) / binHz);
	});
}

/** The A or C weighting in dB at `frequency`, from the IEC 61672 formulas. Z is flat. */
export function weightingDb(weighting: Weighting, frequency: number): number {
	if (weighting === 'Z') return 0;
	const squared = frequency * frequency;
	const [f1, f2, f3, f4] = [20.6, 107.7, 737.9, 12194];
	if (weighting === 'C') {
		const response = (f4 ** 2 * squared) / ((squared + f1 ** 2) * (squared + f4 ** 2));
		return 20 * Math.log10(response) + C_WEIGHTING_AT_1K_DB;
	}
	const response = (f4 ** 2 * squared * squared) / ((squared + f1 ** 2) * Math.sqrt((squared + f2 ** 2) * (squared + f3 ** 2)) * (squared + f4 ** 2));
	return 20 * Math.log10(response) + A_WEIGHTING_AT_1K_DB;
}

/** The weighted level of all the bins together, in dBFS, with `correctionDb` taken off each
 *  bin's frequency first, like a mic's calibration. */
export function weightedLevel(powers: Float64Array, binHz: number, weighting: Weighting, correctionDb: (frequency: number) => number = () => 0): number {
	let sum = 0;
	for (let bin = 1; bin < powers.length; bin++) {
		const frequency = bin * binHz;
		sum += powers[bin] * powerOf(weightingDb(weighting, frequency) - correctionDb(frequency));
	}
	return dbOf(sum);
}

/** Bin powers averaged over time. Exponential with a time constant, or a plain running mean
 *  when `seconds` is infinite, which settles on the true average for steady noise. */
export class PowerAverage {
	private average: Float64Array | null = null;
	private frames = 0;
	private seconds: number;

	constructor(seconds: number) {
		this.seconds = seconds;
	}

	setSeconds(seconds: number): void {
		this.seconds = seconds;
		this.reset();
	}

	reset(): void {
		this.average = null;
		this.frames = 0;
	}

	add(powers: Float64Array, elapsedSeconds: number): Float64Array {
		if (!this.average || this.average.length !== powers.length) {
			this.average = Float64Array.from(powers);
			this.frames = 1;
			return this.average;
		}
		this.frames++;
		const share = Number.isFinite(this.seconds) ? 1 - Math.exp(-elapsedSeconds / this.seconds) : 1 / this.frames;
		for (let bin = 0; bin < powers.length; bin++) this.average[bin] += share * (powers[bin] - this.average[bin]);
		return this.average;
	}
}
