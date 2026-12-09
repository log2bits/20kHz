// The test signals the Measure tab plays, all made here, so there's nothing to license or
// download. Each is a mono loop at an RMS level of 1, which the generator scales to the level
// picked, so switching signals doesn't jump in loudness.

export type SignalId = 'pink' | 'white' | 'brown' | 'tone' | 'glide';

export const SIGNALS: { id: SignalId; name: string; title: string }[] = [
	{ id: 'pink', name: 'Pink noise', title: 'The same energy in every octave. What an RTA and a room EQ are judged with' },
	{ id: 'white', name: 'White noise', title: 'The same energy at every frequency, so it sounds bright' },
	{ id: 'brown', name: 'Brown noise', title: 'Falls 6 dB an octave, so it sounds deep and soft' },
	{ id: 'tone', name: 'Tone', title: 'One steady sine at a frequency you pick, for hunting a rattle or a room mode' },
	{ id: 'glide', name: 'Sine glide', title: 'One tone gliding from 20 Hz to 20 kHz, for hearing peaks and dips' },
];

export const NOISE_SECONDS = 10;
export const GLIDE_SECONDS = 16;
export const GLIDE_FROM_HZ = 20;
export const GLIDE_TO_HZ = 20000;
/** Fades at the ends, so the loop doesn't click. */
const FADE_SECONDS = 0.02;
/** Brown noise is white noise added up, leaking this much each sample so it doesn't drift off. */
const BROWN_LEAK = 0.998;

/** Where the glide is, `seconds` into it. */
export function glideFrequencyAt(seconds: number): number {
	const share = (seconds % GLIDE_SECONDS) / GLIDE_SECONDS;
	return GLIDE_FROM_HZ * (GLIDE_TO_HZ / GLIDE_FROM_HZ) ** share;
}

function scaledToUnitRms(samples: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
	let sum = 0;
	for (const sample of samples) sum += sample * sample;
	const rms = Math.sqrt(sum / samples.length) || 1;
	for (let index = 0; index < samples.length; index++) samples[index] /= rms;
	return samples;
}

function fadeEnds(samples: Float32Array, sampleRate: number): void {
	const length = Math.round(FADE_SECONDS * sampleRate);
	for (let index = 0; index < length; index++) {
		const gain = index / length;
		samples[index] *= gain;
		samples[samples.length - 1 - index] *= gain;
	}
}

const white = () => Math.random() * 2 - 1;

/** Pink noise from Paul Kellet's filter on white noise. */
function pink(length: number): Float32Array<ArrayBuffer> {
	const samples = new Float32Array(length);
	let [b0, b1, b2, b3, b4, b5, b6] = [0, 0, 0, 0, 0, 0, 0];
	for (let index = 0; index < length; index++) {
		const noise = white();
		b0 = 0.99886 * b0 + noise * 0.0555179;
		b1 = 0.99332 * b1 + noise * 0.0750759;
		b2 = 0.969 * b2 + noise * 0.153852;
		b3 = 0.8665 * b3 + noise * 0.3104856;
		b4 = 0.55 * b4 + noise * 0.5329522;
		b5 = -0.7616 * b5 - noise * 0.016898;
		samples[index] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + noise * 0.5362;
		b6 = noise * 0.115926;
	}
	return samples;
}

function brown(length: number): Float32Array<ArrayBuffer> {
	const samples = new Float32Array(length);
	let level = 0;
	for (let index = 0; index < length; index++) {
		level = BROWN_LEAK * level + white();
		samples[index] = level;
	}
	return samples;
}

/** A sine gliding up at an even rate in octaves. */
function glide(sampleRate: number): Float32Array<ArrayBuffer> {
	const rate = Math.log(GLIDE_TO_HZ / GLIDE_FROM_HZ);
	return Float32Array.from({ length: Math.round(GLIDE_SECONDS * sampleRate) }, (_, index) => {
		const time = index / sampleRate;
		// The phase is the integral of the exponentially rising frequency.
		return Math.sin(((2 * Math.PI * GLIDE_FROM_HZ * GLIDE_SECONDS) / rate) * (Math.exp((rate * time) / GLIDE_SECONDS) - 1));
	});
}

/** One loop of a signal at an RMS of 1. The tone is an oscillator, so it has none. */
export function signalLoop(id: Exclude<SignalId, 'tone'>, sampleRate: number): Float32Array<ArrayBuffer> {
	const noiseLength = Math.round(NOISE_SECONDS * sampleRate);
	const samples = id === 'pink' ? pink(noiseLength) : id === 'white' ? Float32Array.from({ length: noiseLength }, white) : id === 'brown' ? brown(noiseLength) : glide(sampleRate);
	scaledToUnitRms(samples);
	fadeEnds(samples, sampleRate);
	return samples;
}
