// Turns an analyser's FFT into a line the graph can draw: one level per graph frequency,
// averaged over a sixth of an octave so it reads like the measurements do, tilted so pink
// noise comes out flat, and centered so the line's middle sits at 0 dB.

/** Each point averages this wide a band, in octaves. */
const BAND_OCTAVES = 1 / 6;
/** Low bands hold only a bin or two, which jumps around, so each takes at least this many. */
const MIN_BINS_EACH_SIDE = 3;
/** Pink noise falls 3 dB an octave in FFT bins, so this lifts it back to flat. */
const PINK_TILT_DB_PER_OCTAVE = 3;
const TILT_PIVOT_HZ = 1000;
/** Below this the analyser has nothing to say, so a point drops out of the line. */
export const SILENT_DB = -140;

/** The level at each of `frequencies`, in dB, or null where it's silent. `binsDb` is an
 *  AnalyserNode's getFloatFrequencyData, with bins `sampleRate / fftSize` apart. */
export function spectrumLine(binsDb: Float32Array, sampleRate: number, frequencies: number[]): (number | null)[] {
	const binWidth = sampleRate / 2 / binsDb.length;
	const halfBand = 2 ** (BAND_OCTAVES / 2);
	const levels = frequencies.map((frequency) => {
		const center = Math.round(frequency / binWidth);
		const low = Math.max(1, Math.min(center - MIN_BINS_EACH_SIDE, Math.floor(frequency / halfBand / binWidth)));
		const high = Math.min(binsDb.length - 1, Math.max(center + MIN_BINS_EACH_SIDE, Math.ceil((frequency * halfBand) / binWidth)));
		let power = 0;
		for (let bin = low; bin <= high; bin++) power += 10 ** (binsDb[bin] / 10);
		const level = 10 * Math.log10(power / (high - low + 1));
		if (!(level > SILENT_DB)) return null;
		return level + PINK_TILT_DB_PER_OCTAVE * Math.log2(frequency / TILT_PIVOT_HZ);
	});
	const heard = levels.filter((level): level is number => level !== null).sort((a, b) => a - b);
	if (heard.length === 0) return levels;
	const middle = heard[Math.floor(heard.length / 2)];
	return levels.map((level) => (level === null ? null : level - middle));
}
