// A made-up room to measure without a mic: the impulse response of a speaker at a seat, with a
// few bass modes that ring, some early reflections, treble that falls off, and a quiet noise
// floor. The Measure tab can pick it as an input, which shows how measuring works before
// buying a mic, and lets the tab be tested end to end.

/** The room's modes: frequency, how far over the direct sound it peaks, and how long it rings
 *  in seconds to fall 60 dB. A negative peak rings out of phase, which digs a dip beside it. */
const MODES: { hz: number; peak: number; ringSeconds: number }[] = [
	{ hz: 43, peak: 3, ringSeconds: 0.5 },
	{ hz: 87, peak: -2, ringSeconds: 0.35 },
	{ hz: 118, peak: 1.6, ringSeconds: 0.3 },
	{ hz: 230, peak: -0.8, ringSeconds: 0.15 },
];
/** Wall bounces: delay in milliseconds and level. */
const REFLECTIONS: { milliseconds: number; gain: number }[] = [
	{ milliseconds: 3.1, gain: 0.3 },
	{ milliseconds: 7.4, gain: 0.18 },
	{ milliseconds: 12.9, gain: 0.12 },
	{ milliseconds: 21.5, gain: 0.08 },
];
const ROOM_SECONDS = 0.8;
/** The direct sound comes this late, like a mic a meter and a bit from the speaker. */
const DIRECT_DELAY_SECONDS = 0.004;
/** How loud the room plays back, so a sweep at -12 dBFS reads about -30 dBFS at the mic. */
const ROOM_GAIN = 0.12;
/** Treble falls off past this, like air and a speaker a bit off axis. */
const TREBLE_CORNER_HZ = 9000;
/** A diffuse tail that falls 60 dB in this long. */
const TAIL_RT60_SECONDS = 0.35;
const TAIL_LEVEL = 0.002;
export const NOISE_LEVEL = 0.0004;
const SIXTY_DB = Math.log(1000);

export function simulatedRoomResponse(sampleRate: number): Float32Array<ArrayBuffer> {
	const length = Math.round(ROOM_SECONDS * sampleRate);
	const response = new Float32Array(length);
	const direct = Math.round(DIRECT_DELAY_SECONDS * sampleRate);
	response[direct] = 1;
	for (const reflection of REFLECTIONS) response[direct + Math.round((reflection.milliseconds / 1000) * sampleRate)] += reflection.gain;
	for (let index = direct; index < length; index++) {
		const time = (index - direct) / sampleRate;
		let ringing = 0;
		for (const mode of MODES) {
			// A ringing sine's spectrum peaks at its amplitude times half its time constant, in
			// samples, so this one peaks `peak` times over the direct sound's single sample.
			const timeConstant = mode.ringSeconds / SIXTY_DB;
			const amplitude = (2 * mode.peak) / (timeConstant * sampleRate);
			ringing += amplitude * Math.exp(-time / timeConstant) * Math.sin(2 * Math.PI * mode.hz * time);
		}
		const tail = TAIL_LEVEL * (Math.random() * 2 - 1) * Math.exp((-SIXTY_DB * time) / TAIL_RT60_SECONDS);
		response[index] += ringing + tail;
	}
	// A one-pole low pass rolls the treble off.
	const smoothing = Math.exp((-2 * Math.PI * TREBLE_CORNER_HZ) / sampleRate);
	let state = 0;
	for (let index = 0; index < length; index++) {
		state = (1 - smoothing) * response[index] + smoothing * state;
		response[index] = state * ROOM_GAIN;
	}
	return response;
}
