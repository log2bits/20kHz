// The player's test sounds, all made here, so there's nothing to license or download: pink
// noise and a sine sweep. A steady tone is an oscillator, made by the player itself.

export type SampleId = 'pink' | 'sweep' | 'tone';

export const SAMPLES: { id: SampleId; name: string; title: string }[] = [
	{ id: 'pink', name: 'Pink noise', title: "The same energy in every octave, for hearing an EQ's overall balance" },
	{ id: 'sweep', name: 'Sine sweep', title: 'One tone gliding from 20 Hz to 20 kHz, for finding peaks and dips' },
	{ id: 'tone', name: 'Tone', title: 'One steady sine at a frequency you pick' },
];

const NOISE_SECONDS = 8;
/** How long the sweep takes from bottom to top. */
export const SWEEP_SECONDS = 16;
export const SWEEP_FROM_HZ = 20;
export const SWEEP_TO_HZ = 20000;
/** Fades at the ends, so the loop doesn't click. */
const FADE_SECONDS = 0.02;
/** A quiet level, so noise and tones aren't harsh before the volume's turned down. */
const TEST_SIGNAL_LEVEL = 0.25;

/** Where the sweep is, `seconds` into it. */
export function sweepFrequencyAt(seconds: number): number {
	const share = (seconds % SWEEP_SECONDS) / SWEEP_SECONDS;
	return SWEEP_FROM_HZ * (SWEEP_TO_HZ / SWEEP_FROM_HZ) ** share;
}

function stereoBuffer(context: BaseAudioContext, seconds: number, fill: (left: Float32Array, right: Float32Array) => void): AudioBuffer {
	const buffer = context.createBuffer(2, Math.round(seconds * context.sampleRate), context.sampleRate);
	fill(buffer.getChannelData(0), buffer.getChannelData(1));
	return buffer;
}

/** Fades both ends of `samples` in place. */
function fadeEnds(samples: Float32Array, sampleRate: number): void {
	const length = Math.round(FADE_SECONDS * sampleRate);
	for (let index = 0; index < length; index++) {
		const gain = index / length;
		samples[index] *= gain;
		samples[samples.length - 1 - index] *= gain;
	}
}

/** Pink noise from Paul Kellet's filter on white noise, different in each ear. */
export function pinkNoise(context: BaseAudioContext): AudioBuffer {
	const fill = (samples: Float32Array) => {
		let [b0, b1, b2, b3, b4, b5, b6] = [0, 0, 0, 0, 0, 0, 0];
		for (let index = 0; index < samples.length; index++) {
			const white = Math.random() * 2 - 1;
			b0 = 0.99886 * b0 + white * 0.0555179;
			b1 = 0.99332 * b1 + white * 0.0750759;
			b2 = 0.969 * b2 + white * 0.153852;
			b3 = 0.8665 * b3 + white * 0.3104856;
			b4 = 0.55 * b4 + white * 0.5329522;
			b5 = -0.7616 * b5 - white * 0.016898;
			samples[index] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11 * TEST_SIGNAL_LEVEL * 4;
			b6 = white * 0.115926;
		}
		fadeEnds(samples, context.sampleRate);
	};
	return stereoBuffer(context, NOISE_SECONDS, (left, right) => {
		fill(left);
		fill(right);
	});
}

/** A sine gliding up at an even rate in octaves, the same in both ears. */
export function sineSweep(context: BaseAudioContext): AudioBuffer {
	const rate = Math.log(SWEEP_TO_HZ / SWEEP_FROM_HZ);
	return stereoBuffer(context, SWEEP_SECONDS, (left, right) => {
		for (let index = 0; index < left.length; index++) {
			const time = index / context.sampleRate;
			// The phase is the integral of the exponentially rising frequency.
			const phase = ((2 * Math.PI * SWEEP_FROM_HZ * SWEEP_SECONDS) / rate) * (Math.exp((rate * time) / SWEEP_SECONDS) - 1);
			left[index] = TEST_SIGNAL_LEVEL * Math.sin(phase);
		}
		fadeEnds(left, context.sampleRate);
		right.set(left);
	});
}
