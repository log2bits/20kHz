// Every setting that shapes the live spectrum, live, so the tuning panel can change them while
// music plays. Temporary: once the look is settled, these go back to being constants.

export const SPECTRUM_DEFAULTS = {
	/** 8192 samples is a sixth of a second at 48 kHz, short enough that notes don't run
	 *  together, with bins 5.9 Hz apart. */
	fftSize: 8192,
	/** The analyser's own smoothing over time, 0 to just under 1. Light, so each note shows as
	 *  it plays. The drawing eases the falls itself. */
	analyserSmoothing: 0.5,
	/** Each point averages at least 1 / this of an octave. */
	averageFraction: 12,
	/** A Gaussian across frequency after reading, its full width at half height in octaves. 0 is off. */
	smoothingOctaves: 0,
	/** Smooth power rather than dB, which favors peaks. */
	smoothPower: true,
	/** One point per device pixel rather than per CSS pixel. */
	devicePixels: false,
	/** How much of the last frame a rising level keeps, 0 to just under 1. */
	riseHold: 0,
	/** How much of the last frame a falling level keeps. */
	fallHold: 0.5,
	/** The share of the plot's height it draws in, from the bottom. */
	heightShare: 0.45,
	/** How many dB it shows under its top. */
	rangeDb: 66,
	followPeak: true,
	headroomDb: 3,
	/** How fast a followed top settles back down, in dB per frame. */
	topFallDb: 0.03,
	/** The top when it doesn't follow the peak, in dBFS. */
	fixedTopDbfs: -10,
	/** Tilts the levels around 1 kHz, in dB per octave. */
	tiltDbPerOctave: 0,
	lineOpacity: 0.3,
	lineWidth: 1.25,
	fillTopOpacity: 0.1,
	fillBottomOpacity: 0.01,
	accentColor: false,
};

export type SpectrumSettings = typeof SPECTRUM_DEFAULTS;

class SpectrumTuning {
	settings = $state<SpectrumSettings>({ ...SPECTRUM_DEFAULTS });

	reset(): void {
		this.settings = { ...SPECTRUM_DEFAULTS };
	}
}

export const spectrumTuning = new SpectrumTuning();
