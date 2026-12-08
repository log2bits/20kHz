// The player's built-in sounds, all made here, so there's nothing to license or download:
// pink noise, a sine sweep, and a short demo loop with drums, bass and chords. A steady tone
// is an oscillator, made by the player itself.

export type SampleId = 'demo' | 'pink' | 'sweep' | 'tone';

export const SAMPLES: { id: SampleId; name: string; title: string }[] = [
	{ id: 'demo', name: 'Demo loop', title: 'Drums, bass and chords, made in the browser' },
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

const BEATS_PER_MINUTE = 96;
const BARS = 4;
const BEATS_PER_BAR = 4;
/** A minor progression, as MIDI notes: Am, F, C, G. */
const CHORDS = [
	[57, 60, 64],
	[53, 57, 60],
	[48, 52, 55],
	[55, 59, 62],
];
const BASS_NOTES = [45, 41, 48, 43];

const noteHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Four bars of drums, bass and chords, rendered offline once. */
export async function demoLoop(sampleRate: number): Promise<AudioBuffer> {
	const beat = 60 / BEATS_PER_MINUTE;
	const seconds = BARS * BEATS_PER_BAR * beat;
	const context = new OfflineAudioContext(2, Math.round(seconds * sampleRate), sampleRate);
	const master = context.createGain();
	master.gain.value = 0.5;
	master.connect(context.destination);
	const noise = pinkNoise(context);

	for (let bar = 0; bar < BARS; bar++) {
		const barStart = bar * BEATS_PER_BAR * beat;
		for (let step = 0; step < BEATS_PER_BAR * 2; step++) {
			const time = barStart + (step * beat) / 2;
			if (step % 4 === 0 || step === 5) kick(context, master, time);
			if (step % 4 === 2) snare(context, master, noise, time);
			hat(context, master, noise, time, step % 2 === 0 ? 0.12 : 0.07);
		}
		for (let step = 0; step < BEATS_PER_BAR * 2; step++) bass(context, master, noteHz(BASS_NOTES[bar] + (step === 6 ? 12 : 0)), barStart + (step * beat) / 2, beat / 2);
		for (const note of CHORDS[bar]) pad(context, master, noteHz(note), barStart, BEATS_PER_BAR * beat);
	}
	return context.startRendering();
}

function envelope(context: BaseAudioContext, destination: AudioNode, time: number, peak: number, decay: number): GainNode {
	const gain = context.createGain();
	gain.gain.setValueAtTime(0, time);
	gain.gain.linearRampToValueAtTime(peak, time + 0.004);
	gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
	gain.connect(destination);
	return gain;
}

function kick(context: BaseAudioContext, destination: AudioNode, time: number): void {
	const oscillator = context.createOscillator();
	oscillator.frequency.setValueAtTime(140, time);
	oscillator.frequency.exponentialRampToValueAtTime(45, time + 0.12);
	oscillator.connect(envelope(context, destination, time, 0.9, 0.35));
	oscillator.start(time);
	oscillator.stop(time + 0.4);
}

function noiseBurst(context: BaseAudioContext, destination: AudioNode, noise: AudioBuffer, time: number, type: BiquadFilterType, frequency: number, peak: number, decay: number): void {
	const source = context.createBufferSource();
	source.buffer = noise;
	const filter = context.createBiquadFilter();
	filter.type = type;
	filter.frequency.value = frequency;
	source.connect(filter).connect(envelope(context, destination, time, peak, decay));
	source.start(time, Math.random() * (noise.duration - 1));
	source.stop(time + decay + 0.05);
}

function snare(context: BaseAudioContext, destination: AudioNode, noise: AudioBuffer, time: number): void {
	noiseBurst(context, destination, noise, time, 'bandpass', 1800, 1.6, 0.18);
	const body = context.createOscillator();
	body.frequency.value = 190;
	body.connect(envelope(context, destination, time, 0.25, 0.1));
	body.start(time);
	body.stop(time + 0.15);
}

function hat(context: BaseAudioContext, destination: AudioNode, noise: AudioBuffer, time: number, peak: number): void {
	noiseBurst(context, destination, noise, time, 'highpass', 7000, peak * 3, 0.05);
}

function bass(context: BaseAudioContext, destination: AudioNode, frequency: number, time: number, length: number): void {
	const oscillator = context.createOscillator();
	oscillator.type = 'sawtooth';
	oscillator.frequency.value = frequency;
	const filter = context.createBiquadFilter();
	filter.type = 'lowpass';
	filter.frequency.setValueAtTime(900, time);
	filter.frequency.exponentialRampToValueAtTime(200, time + length);
	oscillator.connect(filter).connect(envelope(context, destination, time, 0.22, length * 0.95));
	oscillator.start(time);
	oscillator.stop(time + length);
}

function pad(context: BaseAudioContext, destination: AudioNode, frequency: number, time: number, length: number): void {
	const filter = context.createBiquadFilter();
	filter.type = 'lowpass';
	filter.frequency.value = 2400;
	const gain = context.createGain();
	gain.gain.setValueAtTime(0, time);
	gain.gain.linearRampToValueAtTime(0.05, time + 0.3);
	gain.gain.setValueAtTime(0.05, time + length - 0.3);
	gain.gain.linearRampToValueAtTime(0, time + length);
	filter.connect(gain).connect(destination);
	for (const [detune, pan] of [
		[-7, -0.6],
		[7, 0.6],
	]) {
		const oscillator = context.createOscillator();
		oscillator.type = 'sawtooth';
		oscillator.frequency.value = frequency;
		oscillator.detune.value = detune;
		const panner = context.createStereoPanner();
		panner.pan.value = pan;
		oscillator.connect(panner).connect(filter);
		oscillator.start(time);
		oscillator.stop(time + length);
	}
}
