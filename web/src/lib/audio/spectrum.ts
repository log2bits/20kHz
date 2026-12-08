// Turns an analyser's FFT into a line the graph can draw: one level per graph frequency, the
// power in a sixth of an octave around it, in dB full scale. Bands a fixed share of an octave
// wide hold more bins as they go up, so pink noise comes out flat, the way it sounds.

/** Each point covers this wide a band, in octaves. */
const BAND_OCTAVES = 1 / 6;
/** Low bands hold only a bin or two, which jumps around, so each averages at least this many. */
const MIN_BINS_EACH_SIDE = 3;
/** An AnalyserNode scales its FFT by 1 / size and applies a Blackman window, whose mean
 *  square is 0.3046. So noise reads this much below the power each bin really holds, counting
 *  the one-sided spectrum's factor of 2. */
const ANALYSER_NOISE_LOSS_DB = 10 * Math.log10(2 / 0.3046);
/** Below this the analyser has nothing to say, so a point drops out of the line. */
export const SILENT_DB = -140;

/** The power in the band around each of `frequencies`, in dBFS, or null where it's silent.
 *  `binsDb` is an AnalyserNode's getFloatFrequencyData, with bins `sampleRate / fftSize` apart.
 *  The bins are averaged, then scaled to the band's width, so a band that borrows bins from its
 *  neighbors reads the same as one that doesn't. */
export function spectrumLine(binsDb: Float32Array, sampleRate: number, frequencies: number[]): (number | null)[] {
	const binWidth = sampleRate / 2 / binsDb.length;
	const halfBand = 2 ** (BAND_OCTAVES / 2);
	return frequencies.map((frequency) => {
		const bandLow = frequency / halfBand;
		const bandHigh = frequency * halfBand;
		const center = Math.round(frequency / binWidth);
		const low = Math.max(1, Math.min(center - MIN_BINS_EACH_SIDE, Math.floor(bandLow / binWidth)));
		const high = Math.min(binsDb.length - 1, Math.max(center + MIN_BINS_EACH_SIDE, Math.ceil(bandHigh / binWidth)));
		let power = 0;
		for (let bin = low; bin <= high; bin++) power += 10 ** (binsDb[bin] / 10);
		const binsInBand = (bandHigh - bandLow) / binWidth;
		const level = 10 * Math.log10((power / (high - low + 1)) * binsInBand) + ANALYSER_NOISE_LOSS_DB;
		return level > SILENT_DB ? level : null;
	});
}
