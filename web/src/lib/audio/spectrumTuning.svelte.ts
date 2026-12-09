// Every setting that shapes the live spectrum, live, so the tuning panel can change them while
// music plays. Temporary: once the look is settled, these go back to being constants.

export const SPECTRUM_DEFAULTS = {
	/** The FFT for everything above the crossover. 4096 samples is under a tenth of a second at
	 *  48 kHz, so it keeps up with the beat, with bins 11.7 Hz apart. */
	fftSize: 4096,
	/** The analyser's own smoothing over time, 0 to just under 1. */
	analyserSmoothing: 0,
	/** A longer FFT for the bass, where the short one's bins are a third of an octave wide. */
	bassFftSize: 16384,
	bassAnalyserSmoothing: 0,
	/** Under this the long FFT draws, over it the short one. 0 uses the short one everywhere. */
	crossoverHz: 250,
	/** How wide the blend between them is, in octaves. */
	crossoverOctaves: 1,
	/** Draws a smooth curve through bins wider than a pixel, not straight lines. */
	smoothBins: true,
	/** Averages each point over this many of its own cycles, so the bass, whose cycles are long,
	 *  averages longer than the treble. 0 is off. */
	timeCycles: 0,
	/** Each point averages at least 1 / this of an octave. */
	averageFraction: 96,
	/** A Gaussian across frequency after reading, its full width at half height in octaves. 0 is off. */
	smoothingOctaves: 0.02,
	/** Smooth power rather than dB, which favors peaks. */
	smoothPower: true,
	/** One point per device pixel rather than per CSS pixel. */
	devicePixels: true,
	/** How much of the last frame a rising level keeps, 0 to just under 1. */
	riseHold: 0,
	/** How much of the last frame a falling level keeps. */
	fallHold: 0,
	/** The share of the plot's height it draws in, from the bottom. */
	heightShare: 0.45,
	/** How many dB it shows under its top. */
	rangeDb: 92,
	followPeak: false,
	headroomDb: 3,
	/** How fast a followed top settles back down, in dB per frame. */
	topFallDb: 0.09,
	/** The top when it doesn't follow the peak, in dBFS. */
	fixedTopDbfs: -5,
	/** Tilts the levels around 1 kHz, in dB per octave. */
	tiltDbPerOctave: 0,
	lineOpacity: 1,
	lineWidth: 1,
	fillTopOpacity: 0.6,
	fillBottomOpacity: 0,
	accentColor: true,
};

export type SpectrumSettings = typeof SPECTRUM_DEFAULTS;

class SpectrumTuning {
	settings = $state<SpectrumSettings>({ ...SPECTRUM_DEFAULTS });

	reset(): void {
		this.settings = { ...SPECTRUM_DEFAULTS };
	}
}

export const spectrumTuning = new SpectrumTuning();
