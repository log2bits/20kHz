// The Measure tab's sound: the mic and its calibration, the test signal generator, the RTA,
// the sound level meter and sweep measurements. It has its own AudioContext, so measuring
// never goes through the player's EQ unless the generator asks for it, and the input and
// output share one clock.

import eqProcessorUrl from '../../workers/eqProcessor.ts?worker&url';
import recorderProcessorUrl from '../../workers/recorderProcessor.ts?worker&url';
import { analyzeSweep, measurementSweep, parseMicCalibration, type MicCalibration } from '../core';
import { coefficientsOf } from '../biquad';
import { DISPLAY_GRID } from '../curveMath';
import type { PlayingEq } from '../audio/player.svelte';
import { bandLevels, binPowers, PowerAverage, weightedLevel, type Weighting } from './levels';
import { averaged, correctionAt, fromSweep, nextName, type Measurement, type Speakers } from './measurement';
import { signalLoop, type SignalId } from './signals';
import { NOISE_LEVEL, simulatedRoomResponse } from './simulatedRoom';
import { CALIBRATOR_SPL } from './units';

export const SIMULATED_INPUT = 'simulated-room';
/** The browser's default mic. Before the page may use a mic, the browser hides their names
 *  and ids, so this is the one way to pick a real mic, and opening it asks for permission. */
const DEFAULT_MIC_INPUT = '';
const SIMULATED_ROOM: Input = { id: SIMULATED_INPUT, label: 'Simulated room' };
const UNNAMED_MICS: Input[] = [{ id: DEFAULT_MIC_INPUT, label: 'Your mic (asks to use it)' }, SIMULATED_ROOM];
export type Band = 'full' | 'octave' | 'third';
export type RtaAveraging = 'fast' | 'slow' | 'steady';
export type MeterSpeed = 'fast' | 'slow';

/** The RTA's analyser takes the most the browser allows, for 1.5 Hz bins at 48 kHz. */
const RTA_FFT_SIZE = 32768;
/** The meter's is short enough to follow a level as it changes. */
const METER_FFT_SIZE = 8192;
/** Seconds for each speed, as sound level meters define them. */
const METER_SECONDS: Record<MeterSpeed, number> = { fast: 0.125, slow: 1 };
const RTA_SECONDS: Record<RtaAveraging, number> = { fast: 0.25, slow: 2, steady: Infinity };
/** The live readings update this often, which is plenty for eyes and light on the graph. */
const READ_EVERY_MS = 100;
/** A band filter's Q for each width, for two in a row. */
const BAND_Q: Record<Exclude<Band, 'full'>, number> = { octave: 1.41, third: 4.32 };
const DEFAULT_LEVEL_DB = -20;
const DEFAULT_TONE_HZ = 1000;
const DEFAULT_BAND_HZ = 1000;
/** Quiet before the sweep, to hear the noise, and after it, for the room to ring out. */
const LEAD_SECONDS = 0.5;
const TAIL_SECONDS = 1.5;
/** The last blocks from the recorder arrive a moment after it's told to stop. */
const RECORDER_DRAIN_MS = 150;
/** How much of the impulse response the response is read from: enough for a room's modes. */
const WINDOW_SECONDS = 0.5;
export const DEFAULT_SWEEP_SECONDS = 6;
export const DEFAULT_SWEEP_LEVEL_DB = -12;
/** A mic too quiet to trust, or too close to clipping. */
export const QUIET_INPUT_DBFS = -70;
export const LOUD_INPUT_DBFS = -6;

export interface Input {
	id: string;
	label: string;
}

interface Engine {
	context: AudioContext;
	/** Where the input arrives, mic or simulated room, before everything that listens to it. */
	micBus: GainNode;
	/** Feeds the simulated room, which hears whatever plays. */
	roomBus: GainNode;
	rta: AnalyserNode;
	meter: AnalyserNode;
	recorder: AudioWorkletNode;
	output: ChannelMergerNode;
}

const gainOf = (db: number) => 10 ** (db / 20);

export class Measurer {
	inputs = $state<Input[]>(UNNAMED_MICS);
	inputId = $state(SIMULATED_INPUT);
	/** Set once the browser has let the page use a mic, after which inputs have names. */
	micAllowed = $state(false);
	calibration = $state.raw<MicCalibration | null>(null);
	calibrationName = $state('');
	/** dB SPL minus dBFS, typed in from a meter, which wins over the file's sensitivity. */
	manualOffsetDb = $state<number | null>(null);
	error = $state('');

	/** The input's level, unweighted, in dBFS. */
	inputDbfs = $state<number | null>(null);
	weighting = $state<Weighting>('A');
	meterSpeed = $state<MeterSpeed>('fast');
	/** The meter's reading in dB SPL when calibrated, else dBFS. */
	meterDb = $state<number | null>(null);

	rtaOn = $state(false);
	rtaAveraging = $state<RtaAveraging>('slow');
	rtaFraction = $state(12);
	/** The RTA on the display grid, or null while it's off. */
	rta = $state.raw<number[] | null>(null);

	signal = $state<SignalId>('pink');
	band = $state<Band>('full');
	bandHz = $state(DEFAULT_BAND_HZ);
	toneHz = $state(DEFAULT_TONE_HZ);
	signalSpeakers = $state<Speakers>('both');
	signalLevelDb = $state(DEFAULT_LEVEL_DB);
	throughEq = $state(false);
	signalPlaying = $state(false);
	/** When the glide started, to show where it is. */
	signalStartedAt = $state(0);

	sweepSpeakers = $state<Speakers>('both');
	sweepSeconds = $state(DEFAULT_SWEEP_SECONDS);
	sweepLevelDb = $state(DEFAULT_SWEEP_LEVEL_DB);
	/** What a measurement is doing, for the button and its progress. */
	phase = $state<'idle' | 'sweeping' | 'reading'>('idle');
	measurements = $state<Measurement[]>([]);

	readonly offsetDb = $derived(this.manualOffsetDb ?? (this.calibration?.sensitivity_dbfs != null ? CALIBRATOR_SPL - this.calibration.sensitivity_dbfs : null));
	readonly inputLabel = $derived(this.inputs.find((input) => input.id === this.inputId)?.label ?? 'a mic');
	readonly nextName = $derived(nextName(this.measurements, this.sweepSpeakers));

	private engine: Promise<Engine> | null = null;
	private ready: Engine | null = null;
	private micSource: AudioNode | null = null;
	private micStream: MediaStream | null = null;
	private signalNodes: AudioNode[] = [];
	private eq: PlayingEq | null = null;
	private eqNode: AudioWorkletNode | null = null;
	private rtaAverage = new PowerAverage(RTA_SECONDS.slow);
	private meterPower: number | null = null;
	private loops = new Map<string, AudioBuffer>();
	private nextId = 1;
	private readonly pausePlayer: () => void;

	constructor(pausePlayer: () => void) {
		this.pausePlayer = pausePlayer;
		void this.listInputs();
		navigator.mediaDevices?.addEventListener?.('devicechange', () => void this.listInputs());
	}

	/** Reads the input while the tab is open. Returns the way to stop. */
	watch(): () => void {
		let frame = 0;
		let last = performance.now();
		const tick = (now: number) => {
			frame = requestAnimationFrame(tick);
			if (now - last < READ_EVERY_MS) return;
			this.read((now - last) / 1000);
			last = now;
		};
		frame = requestAnimationFrame(tick);
		void this.start().then(() => this.connectInput());
		return () => cancelAnimationFrame(frame);
	}

	async chooseInput(id: string): Promise<void> {
		this.inputId = id;
		await this.connectInput();
	}

	async loadCalibration(file: File): Promise<void> {
		try {
			this.calibration = parseMicCalibration(await file.text());
			this.calibrationName = file.name;
			this.manualOffsetDb = null;
			this.error = '';
		} catch (error) {
			this.error = `${file.name}: ${error instanceof Error ? error.message : String(error)}`;
		}
	}

	clearCalibration(): void {
		this.calibration = null;
		this.calibrationName = '';
	}

	/** Sets the meter to read `splDb` right now, from a meter or calibrator the user trusts. */
	calibrateTo(splDb: number): void {
		if (this.meterDb === null) return;
		const dbfs = this.meterDb - (this.offsetDb ?? 0);
		this.manualOffsetDb = splDb - dbfs;
	}

	setRtaAveraging(averaging: RtaAveraging): void {
		this.rtaAveraging = averaging;
		this.rtaAverage.setSeconds(RTA_SECONDS[averaging]);
	}

	resetRta(): void {
		this.rtaAverage.reset();
	}

	setRta(on: boolean): void {
		this.rtaOn = on;
		this.rtaAverage.reset();
		if (!on) this.rta = null;
	}

	setEq(eq: PlayingEq | null): void {
		this.eq = eq;
		this.applyEq();
	}

	async playSignal(): Promise<void> {
		const engine = await this.start();
		this.pausePlayer();
		await engine.context.resume();
		this.stopSignal();
		const { context } = engine;
		let source: AudioScheduledSourceNode;
		if (this.signal === 'tone') {
			const oscillator = context.createOscillator();
			oscillator.frequency.value = this.toneHz;
			source = oscillator;
		} else {
			const player = context.createBufferSource();
			player.buffer = this.loop(context, this.signal);
			player.loop = true;
			source = player;
		}
		// A sine's RMS is its peak over root 2.
		const level = context.createGain();
		level.gain.value = gainOf(this.signalLevelDb) * (this.signal === 'tone' ? Math.SQRT2 : 1);
		let last: AudioNode = source;
		const nodes: AudioNode[] = [source];
		if (this.band !== 'full' && this.signal !== 'tone' && this.signal !== 'glide') {
			for (let stage = 0; stage < 2; stage++) {
				const filter = context.createBiquadFilter();
				filter.type = 'bandpass';
				filter.frequency.value = this.bandHz;
				filter.Q.value = BAND_Q[this.band];
				last.connect(filter);
				nodes.push(filter);
				last = filter;
			}
			// Two filters narrow the band, so a gain puts its middle back at full level.
			level.gain.value *= Math.sqrt(BAND_Q[this.band] / BAND_Q.octave) * 2;
		}
		last.connect(level);
		nodes.push(level);
		last = level;
		if (this.throughEq) {
			const eq = new AudioWorkletNode(context, 'eq', { outputChannelCount: [1] });
			last.connect(eq);
			nodes.push(eq);
			last = eq;
			this.eqNode = eq;
			this.applyEq();
		}
		this.toSpeakers(engine, last, this.signalSpeakers);
		source.start();
		this.signalNodes = nodes;
		this.signalPlaying = true;
		this.signalStartedAt = context.currentTime;
		this.rtaAverage.reset();
	}

	stopSignal(): void {
		for (const node of this.signalNodes) {
			if (node instanceof AudioScheduledSourceNode) node.stop();
			node.disconnect();
		}
		this.signalNodes = [];
		this.eqNode = null;
		this.signalPlaying = false;
	}

	/** Where the generator is now, in seconds since it started. */
	signalSeconds(): number {
		return this.ready ? this.ready.context.currentTime - this.signalStartedAt : 0;
	}

	/** Plays a sweep, records it and adds what it measured. */
	async measure(): Promise<void> {
		if (this.phase !== 'idle') return;
		try {
			const engine = await this.start();
			this.pausePlayer();
			this.stopSignal();
			await engine.context.resume();
			await this.connectInput();
			this.phase = 'sweeping';
			const recording = await this.recordSweep(engine);
			this.phase = 'reading';
			// Lets the page draw "Reading" before the analysis holds it up.
			await new Promise((resolve) => setTimeout(resolve, 0));
			const result = analyzeSweep(recording, this.sweepSeconds, engine.context.sampleRate, WINDOW_SECONDS, this.sweepLevelDb, this.calibrationForAnalysis());
			this.measurements = [...this.measurements, fromSweep(result, this.newId(), this.nextName, this.sweepSpeakers)];
			this.error = '';
		} catch (error) {
			this.error = error instanceof Error ? error.message : String(error);
		} finally {
			this.phase = 'idle';
		}
	}

	/** Averages the measurements on show into a new one. */
	averageShown(): void {
		const shown = this.measurements.filter((measurement) => !measurement.hidden);
		if (shown.length < 2) return;
		this.measurements = [...this.measurements.map((measurement) => (shown.includes(measurement) ? { ...measurement, hidden: true } : measurement)), averaged(shown, this.newId())];
	}

	toggleHidden(id: string): void {
		this.measurements = this.measurements.map((measurement) => (measurement.id === id ? { ...measurement, hidden: !measurement.hidden } : measurement));
	}

	rename(id: string, name: string): void {
		this.measurements = this.measurements.map((measurement) => (measurement.id === id ? { ...measurement, name } : measurement));
	}

	remove(id: string): void {
		this.measurements = this.measurements.filter((measurement) => measurement.id !== id);
	}

	private newId(): string {
		return `measurement-${this.nextId++}`;
	}

	/** The calibration the analysis gets: the file's, with the level offset in use. */
	private calibrationForAnalysis(): MicCalibration | null {
		const offset = this.offsetDb;
		if (!this.calibration && offset === null) return null;
		const base = this.calibration ?? { frequencies: [DISPLAY_GRID[0], DISPLAY_GRID[DISPLAY_GRID.length - 1]], values: [0, 0], sensitivity_dbfs: null, serial: null };
		return { ...base, sensitivity_dbfs: offset === null ? null : CALIBRATOR_SPL - offset };
	}

	private async recordSweep(engine: Engine): Promise<Float32Array> {
		const { context, recorder } = engine;
		const sweep = measurementSweep(this.sweepSeconds, context.sampleRate);
		const buffer = context.createBuffer(1, sweep.length, context.sampleRate);
		buffer.copyToChannel(sweep, 0);
		const source = context.createBufferSource();
		source.buffer = buffer;
		const level = context.createGain();
		level.gain.value = gainOf(this.sweepLevelDb);
		source.connect(level);
		this.toSpeakers(engine, level, this.sweepSpeakers);

		const blocks: Float32Array[] = [];
		recorder.port.onmessage = (event: MessageEvent<Float32Array>) => blocks.push(event.data);
		recorder.port.postMessage({ recording: true });
		const startAt = context.currentTime + LEAD_SECONDS;
		source.start(startAt);
		const done = (startAt + this.sweepSeconds + TAIL_SECONDS - context.currentTime) * 1000;
		await new Promise((resolve) => setTimeout(resolve, done));
		recorder.port.postMessage({ recording: false });
		await new Promise((resolve) => setTimeout(resolve, RECORDER_DRAIN_MS));
		recorder.port.onmessage = null;
		source.disconnect();
		level.disconnect();

		const recording = new Float32Array(blocks.reduce((sum, block) => sum + block.length, 0));
		let at = 0;
		for (const block of blocks) {
			recording.set(block, at);
			at += block.length;
		}
		return recording;
	}

	/** Sends `node` to the left, right or both speakers, and to the simulated room. */
	private toSpeakers(engine: Engine, node: AudioNode, speakers: Speakers): void {
		if (speakers !== 'right') node.connect(engine.output, 0, 0);
		if (speakers !== 'left') node.connect(engine.output, 0, 1);
		node.connect(engine.roomBus);
	}

	private loop(context: AudioContext, id: Exclude<SignalId, 'tone'>): AudioBuffer {
		const key = `${id}-${context.sampleRate}`;
		let buffer = this.loops.get(key);
		if (!buffer) {
			const samples = signalLoop(id, context.sampleRate);
			buffer = context.createBuffer(1, samples.length, context.sampleRate);
			buffer.copyToChannel(samples, 0);
			this.loops.set(key, buffer);
		}
		return buffer;
	}

	private applyEq(): void {
		if (!this.eqNode || !this.ready) return;
		const coefficients = (this.eq?.filters ?? []).flatMap((filter) => coefficientsOf(filter, this.ready!.context.sampleRate));
		this.eqNode.port.postMessage({ coefficients });
	}

	private start(): Promise<Engine> {
		this.engine ??= this.build().then((engine) => (this.ready = engine));
		return this.engine;
	}

	private async build(): Promise<Engine> {
		const context = new AudioContext({ latencyHint: 'interactive' });
		await Promise.all([context.audioWorklet.addModule(eqProcessorUrl), context.audioWorklet.addModule(recorderProcessorUrl)]);
		const micBus = context.createGain();
		const rta = context.createAnalyser();
		rta.fftSize = RTA_FFT_SIZE;
		rta.smoothingTimeConstant = 0;
		const meter = context.createAnalyser();
		meter.fftSize = METER_FFT_SIZE;
		meter.smoothingTimeConstant = 0;
		const recorder = new AudioWorkletNode(context, 'recorder', { numberOfOutputs: 1, outputChannelCount: [1] });
		// The recorder only runs when something downstream pulls on it, so it feeds silence out.
		const silence = context.createGain();
		silence.gain.value = 0;
		micBus.connect(rta);
		micBus.connect(meter);
		micBus.connect(recorder).connect(silence).connect(context.destination);
		const output = context.createChannelMerger(2);
		output.connect(context.destination);
		const roomBus = context.createGain();
		roomBus.channelCount = 1;
		roomBus.channelCountMode = 'explicit';
		return { context, micBus, roomBus, rta, meter, recorder, output };
	}

	/** Wires the input picked to the mic bus: a real mic, or the simulated room. */
	private async connectInput(): Promise<void> {
		const engine = await this.start();
		const { context } = engine;
		this.micSource?.disconnect();
		this.micSource = null;
		this.micStream?.getTracks().forEach((track) => track.stop());
		this.micStream = null;
		engine.roomBus.disconnect();
		if (this.inputId === SIMULATED_INPUT) {
			const room = context.createConvolver();
			room.normalize = false;
			const response = simulatedRoomResponse(context.sampleRate);
			const buffer = context.createBuffer(1, response.length, context.sampleRate);
			buffer.copyToChannel(response, 0);
			room.buffer = buffer;
			const noise = context.createBufferSource();
			noise.buffer = this.loop(context, 'pink');
			noise.loop = true;
			const noiseLevel = context.createGain();
			noiseLevel.gain.value = NOISE_LEVEL;
			noise.connect(noiseLevel).connect(engine.micBus);
			noise.start();
			engine.roomBus.connect(room).connect(engine.micBus);
			this.micSource = { disconnect: () => (noise.stop(), noise.disconnect(), room.disconnect()) } as AudioNode;
			return;
		}
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				// Phone-call processing would flatten the very thing being measured.
				audio: { deviceId: this.inputId ? { exact: this.inputId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
			});
			this.micStream = stream;
			const source = context.createMediaStreamSource(stream);
			source.connect(engine.micBus);
			this.micSource = source;
			this.micAllowed = true;
			this.error = '';
			await this.listInputs();
		} catch (error) {
			this.error = `The mic didn't open: ${error instanceof Error ? error.message : String(error)}`;
		}
	}

	/** Lists the mics by name once the browser allows it, and before that offers the default one. */
	async listInputs(): Promise<void> {
		if (!navigator.mediaDevices?.enumerateDevices) return;
		const devices = await navigator.mediaDevices.enumerateDevices();
		const mics = devices.filter((device) => device.kind === 'audioinput' && device.deviceId && device.label);
		this.inputs = mics.length ? [...mics.map((device) => ({ id: device.deviceId, label: device.label })), SIMULATED_ROOM] : UNNAMED_MICS;
		const picked = this.inputs.some((input) => input.id === this.inputId);
		// Opening the default mic gives the real ones names, so it becomes the one it opened.
		if (!picked && this.micStream) this.inputId = this.micStream.getAudioTracks()[0]?.getSettings().deviceId ?? this.inputs[0].id;
	}

	/** Reads the meter and the RTA, `seconds` after the last read. */
	private read(seconds: number): void {
		const engine = this.ready;
		if (!engine) return;
		const { context, meter, rta } = engine;
		const correction = (frequency: number) => correctionAt(this.calibration, frequency);
		const offset = this.offsetDb ?? 0;

		const meterBins = new Float32Array(meter.frequencyBinCount);
		meter.getFloatFrequencyData(meterBins);
		const meterPowers = binPowers(meterBins);
		const meterBinHz = context.sampleRate / meter.fftSize;
		this.inputDbfs = weightedLevel(meterPowers, meterBinHz, 'Z');
		const weighted = 10 ** (weightedLevel(meterPowers, meterBinHz, this.weighting, correction) / 10);
		const share = this.meterPower === null ? 1 : 1 - Math.exp(-seconds / METER_SECONDS[this.meterSpeed]);
		this.meterPower = this.meterPower === null ? weighted : this.meterPower + share * (weighted - this.meterPower);
		this.meterDb = 10 * Math.log10(Math.max(this.meterPower, Number.MIN_VALUE)) + offset;

		if (!this.rtaOn) return;
		const rtaBins = new Float32Array(rta.frequencyBinCount);
		rta.getFloatFrequencyData(rtaBins);
		const averagePowers = this.rtaAverage.add(binPowers(rtaBins), seconds);
		const levels = bandLevels(averagePowers, context.sampleRate / rta.fftSize, DISPLAY_GRID, this.rtaFraction);
		this.rta = levels.map((db, index) => db - correction(DISPLAY_GRID[index]) + offset);
	}
}
