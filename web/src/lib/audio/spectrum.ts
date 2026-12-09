// Turns an analyser's FFT into a line the graph can draw: one level per graph frequency, in dB
// full scale per sixth of an octave, so pink noise comes out flat, the way it sounds. The line
// has a point for every pixel. Where a pixel spans many bins it averages them, and where a bin
// spans many pixels it eases between bins, so the low end curves instead of stepping.
//
// The work that only depends on the frequencies is done once, in a plan. Each frame is then
// one pass over the bins and one over the points.

/** Each level is scaled to this wide a band, in octaves, so the scale reads the same however
 *  many bins a point averages. */
const LEVEL_BAND_OCTAVES = 1 / 6;
/** Under this many bins wide, a point eases between the two nearest bins instead of averaging. */
const EASED_BELOW_BINS = 2;
/** An AnalyserNode scales its FFT by 1 / size and applies a Blackman window, whose mean
 *  square is 0.3046. So noise reads this much below the power each bin really holds, counting
 *  the one-sided spectrum's factor of 2. */
const ANALYSER_NOISE_LOSS_DB = 10 * Math.log10(2 / 0.3046);

export interface SpectrumPlan {
	binCount: number;
	/** For an eased point, the bin position it sits at. For an averaged one, where its band
	 *  starts, in bins. Fractional, so neighboring points' bands slide rather than step. */
	starts: Float64Array;
	/** For an averaged point, where its band ends, in bins. Zero for an eased point. */
	ends: Float64Array;
	/** The narrowest band a point averages, in octaves, which the plan was made for. */
	minAverageOctaves: number;
	/** What turns the mean power around a point into dBFS per sixth of an octave there. */
	offsetsDb: Float64Array;
}

/** The bins behind each of `frequencies`, for an analyser with `binCount` bins at `sampleRate`.
 *  `frequencies` go up, one per pixel or so. */
export function spectrumPlan(frequencies: ArrayLike<number>, binCount: number, sampleRate: number, minAverageOctaves: number): SpectrumPlan {
	const binWidth = sampleRate / 2 / binCount;
	const lastBin = binCount - 1;
	const count = frequencies.length;
	const starts = new Float64Array(count);
	const ends = new Float64Array(count);
	const offsetsDb = new Float64Array(count);
	const minHalfBand = 2 ** (minAverageOctaves / 2);
	const levelBandWidth = 2 ** (LEVEL_BAND_OCTAVES / 2) - 2 ** (-LEVEL_BAND_OCTAVES / 2);
	for (let point = 0; point < count; point++) {
		const frequency = frequencies[point];
		// A pixel's band reaches halfway to each neighbor.
		const below = point > 0 ? Math.sqrt(frequency * frequencies[point - 1]) : frequency / minHalfBand;
		const above = point < count - 1 ? Math.sqrt(frequency * frequencies[point + 1]) : frequency * minHalfBand;
		const low = Math.min(below, frequency / minHalfBand) / binWidth;
		const high = Math.max(above, frequency * minHalfBand) / binWidth;
		if (high - low < EASED_BELOW_BINS) {
			starts[point] = Math.min(lastBin, Math.max(1, frequency / binWidth));
		} else {
			starts[point] = Math.max(1, low);
			ends[point] = Math.min(binCount, Math.max(starts[point] + 1, high));
		}
		offsetsDb[point] = 10 * Math.log10((frequency * levelBandWidth) / binWidth) + ANALYSER_NOISE_LOSS_DB;
	}
	return { binCount, starts, ends, offsetsDb, minAverageOctaves };
}

/** Reads a plan's levels from analyser bins, reusing its buffers from frame to frame. */
export class SpectrumReader {
	readonly plan: SpectrumPlan;
	private readonly powerSums: Float64Array;

	constructor(plan: SpectrumPlan) {
		this.plan = plan;
		this.powerSums = new Float64Array(plan.binCount + 1);
	}

	/** Writes each point's level into `levels`, in dBFS per sixth of an octave, -Infinity where
	 *  it's silent. `binsDb` is an AnalyserNode's getFloatFrequencyData. */
	read(binsDb: Float32Array, levels: Float32Array): void {
		const { starts, ends, offsetsDb } = this.plan;
		const sums = this.powerSums;
		for (let bin = 0; bin < binsDb.length; bin++) sums[bin + 1] = sums[bin] + 10 ** (binsDb[bin] / 10);
		const powerOf = (bin: number) => sums[bin + 1] - sums[bin];
		/** The power summed up to `position` bins, counting part of a bin it ends inside. */
		const sumTo = (position: number) => {
			const whole = Math.floor(position);
			return sums[whole] + (position - whole) * powerOf(Math.min(whole, binsDb.length - 1));
		};
		for (let point = 0; point < levels.length; point++) {
			let power: number;
			if (ends[point] === 0) {
				const position = starts[point];
				const below = Math.floor(position);
				const toward = position - below;
				power = powerOf(below) * (1 - toward) + powerOf(Math.min(below + 1, binsDb.length - 1)) * toward;
			} else {
				power = (sumTo(ends[point]) - sumTo(starts[point])) / (ends[point] - starts[point]);
			}
			levels[point] = 10 * Math.log10(power) + offsetsDb[point];
		}
	}
}
