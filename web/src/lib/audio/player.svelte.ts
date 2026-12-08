// Plays a sound through the EQ: a built-in sound, a test track or the user's own file, into two EQ chains
// that crossfade when the preset changes, then the volume and the output. The live spectrum
// listens before the volume, so it shows the sound itself, the same at any volume. Nothing starts until the first press of play, since browsers only allow
// sound after a click.

import eqProcessorUrl from '../../workers/eqProcessor.ts?worker&url';
import { coefficientsOf } from '../biquad.ts';
import { loudnessChangeDb } from '../loudness.ts';
import type { Filter } from '../types';
import { demoLoop, pinkNoise, sineSweep, type SampleId } from './samples.ts';
import { TRACKS, loadTrackFiles, trackUrl, type TrackFiles } from './tracks.ts';
import { SpectrumReader, spectrumPlan } from './spectrum.ts';

export type Source = { kind: 'sample'; id: SampleId } | { kind: 'track'; id: string } | { kind: 'file'; name: string };

/** What the EQ does. Null plays the sound untouched. */
export interface PlayingEq {
	/** Which preset, so a change to the same one updates in place and a new one crossfades. */
	key: string;
	filters: Filter[];
	preamp: number;
}

export interface Output {
	id: string;
	label: string;
}

const CROSSFADE_SECONDS = 0.01;
/** Gain changes ramp over this, so a volume drag doesn't zipper. */
const SMOOTHING_SECONDS = 0.02;
/** 8192 samples is a sixth of a second at 48 kHz, short enough that notes don't run together,
 *  with bins 5.9 Hz apart. */
const FFT_SIZE = 8192;
/** Light, so each note shows as it plays. The spectrum's drawing eases the falls itself. */
const ANALYSER_SMOOTHING = 0.5;
const DEFAULT_VOLUME_DB = -12;
/** The volume slider's range. Its bottom is silence. */
export const VOLUME_MIN_DB = -48;
export const VOLUME_MAX_DB = 0;
const DEFAULT_TONE_HZ = 1000;
const TONE_LEVEL = 0.25;
const OFF_KEY = 'off';

const SPECTRUM_STORAGE_KEY = '20khz-spectrum-shown';
const LOSSLESS_STORAGE_KEY = '20khz-lossless';

function storedLossless(): boolean {
	try {
		return localStorage.getItem(LOSSLESS_STORAGE_KEY) === 'true';
	} catch {
		return false;
	}
}

function storedSpectrumShown(): boolean {
	try {
		return localStorage.getItem(SPECTRUM_STORAGE_KEY) !== 'false';
	} catch {
		return true;
	}
}

const decibelsToGain = (decibels: number) => 10 ** (decibels / 20);

interface Chain {
	eq: AudioWorkletNode;
	gain: GainNode;
}

interface Engine {
	context: AudioContext;
	input: GainNode;
	chains: [Chain, Chain];
	master: GainNode;
	analyser: AnalyserNode;
}

export class Player {
	playing = $state(false);
	source = $state<Source>({ kind: 'sample', id: 'demo' });
	/** The user's own sounds, decoded, by name. */
	files = $state.raw<{ name: string; buffer: AudioBuffer }[]>([]);
	toneHz = $state(DEFAULT_TONE_HZ);
	volumeDb = $state(DEFAULT_VOLUME_DB);
	/** Turns each preset down by what it adds, so the louder one doesn't win. */
	levelMatched = $state(true);
	/** Off plays the sound untouched, to hear what the EQ changes. */
	eqOn = $state(true);
	/** Draws what's playing on the graphs, after the EQ. */
	spectrumShown = $state(storedSpectrumShown());
	outputs = $state<Output[]>([]);
	/** Empty for the system's default output. */
	outputId = $state('');
	/** Reads the spectrum for a graph each frame, or null when there's nothing to draw. */
	readonly liveSpectrum = $derived(this.spectrumShown && this.playing ? (frequencies: Float64Array, levels: Float32Array) => this.spectrum(frequencies, levels) : null);
	readonly canPickOutput = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
	error = $state('');

	/** Gain nodes on the player's way out, added to the volume, or null when it isn't wired to
	 *  an output and stays silent. */
	private routeGainDb: number | null = 0;
	private engine: Promise<Engine> | null = null;
	private ready: Engine | null = null;
	private eq: PlayingEq | null = null;
	private activeChain = 0;
	private eqKey = OFF_KEY;
	private sourceNode: AudioScheduledSourceNode | null = null;
	private samples = new Map<SampleId, AudioBuffer>();
	/** Which test tracks are uploaded, by id. */
	trackFiles = $state<Record<string, TrackFiles>>({});
	/** The uploaded tracks, in the list's order, with their files. */
	readonly tracks = $derived(TRACKS.flatMap((track) => (this.trackFiles[track.id] ? [{ ...track, ...this.trackFiles[track.id] }] : [])));
	/** The test track playing, or null for any other sound. */
	readonly track = $derived(this.source.kind === 'track' ? (this.tracks.find((track) => this.source.kind === 'track' && track.id === this.source.id) ?? null) : null);
	/** Tracks stream as FLAC rather than AAC. */
	lossless = $state(storedLossless());
	/** Streams test tracks. One for good, since an element can only feed one source node. */
	private trackAudio: { element: HTMLAudioElement; node: MediaElementAudioSourceNode } | null = null;
	/** Where in the sound play stopped, so it picks up from there. */
	private offsetSeconds = 0;
	private startedAt = 0;

	async play(): Promise<void> {
		try {
			const engine = await this.start();
			await engine.context.resume();
			await this.connectSource(engine);
			this.playing = true;
			this.error = '';
		} catch (error) {
			this.error = `Couldn't play: ${error instanceof Error ? error.message : String(error)}`;
		}
	}

	pause(): void {
		if (!this.ready || (!this.sourceNode && this.source.kind !== 'track')) return;
		this.offsetSeconds = this.elapsed();
		this.stopSource();
		this.playing = false;
	}

	toggle(): void {
		if (this.playing) this.pause();
		else void this.play();
	}

	/** Seconds into the sound, wrapped to its length. */
	elapsed(): number {
		if (this.source.kind === 'track' && this.trackAudio) return this.trackAudio.element.currentTime;
		if (!this.ready || !this.playing) return this.offsetSeconds;
		const length = this.bufferLength();
		const seconds = this.offsetSeconds + this.ready.context.currentTime - this.startedAt;
		return length ? seconds % length : seconds;
	}

	/** How long the sound playing is in seconds, or null for one with no end, like the tone. */
	length(): number | null {
		const source = this.source;
		if (source.kind === 'track') return this.track?.seconds ?? null;
		if (source.kind === 'file') return this.files.find((file) => file.name === source.name)?.buffer.duration ?? null;
		if (source.id === 'tone') return null;
		return this.samples.get(source.id)?.duration ?? null;
	}

	/** Jumps to `seconds` into the sound. */
	seek(seconds: number): void {
		if (this.source.kind === 'track' && this.trackAudio) {
			this.trackAudio.element.currentTime = seconds;
			return;
		}
		this.offsetSeconds = seconds;
		if (this.playing && this.ready) void this.connectSource(this.ready);
	}

	/** Switches tracks between FLAC and AAC, carrying on from the same spot. */
	setLossless(on: boolean): void {
		this.lossless = on;
		try {
			localStorage.setItem(LOSSLESS_STORAGE_KEY, String(on));
		} catch {
			// Private windows can refuse storage. The choice just won't stick.
		}
		if (this.source.kind !== 'track' || !this.trackAudio) return;
		this.offsetSeconds = this.trackAudio.element.currentTime;
		if (this.playing && this.ready) {
			this.connectSource(this.ready).catch((error: unknown) => {
				this.error = `Couldn't play: ${error instanceof Error ? error.message : String(error)}`;
			});
		}
	}

	async loadTracks(): Promise<void> {
		this.trackFiles = await loadTrackFiles();
		// The covers are a few KB each, so they're fetched now and the list opens with them drawn.
		for (const files of Object.values(this.trackFiles)) if (files.thumb) new Image().src = trackUrl(files.thumb);
	}

	choose(source: Source): void {
		this.source = source;
		this.offsetSeconds = 0;
		if (this.playing && this.ready) {
			this.connectSource(this.ready).catch((error: unknown) => {
				this.error = `Couldn't play: ${error instanceof Error ? error.message : String(error)}`;
			});
		}
	}

	async addFiles(files: File[]): Promise<void> {
		const engine = await this.start();
		for (const file of files) {
			try {
				const buffer = await engine.context.decodeAudioData(await file.arrayBuffer());
				this.files = [...this.files.filter((each) => each.name !== file.name), { name: file.name, buffer }];
				this.choose({ kind: 'file', name: file.name });
			} catch {
				this.error = `${file.name} isn't a sound this browser can open`;
			}
		}
	}

	removeFile(name: string): void {
		this.files = this.files.filter((each) => each.name !== name);
		if (this.source.kind === 'file' && this.source.name === name) this.choose({ kind: 'sample', id: 'demo' });
	}

	setTone(frequency: number): void {
		this.toneHz = frequency;
		if (this.sourceNode instanceof OscillatorNode) this.sourceNode.frequency.setTargetAtTime(frequency, this.sourceNode.context.currentTime, SMOOTHING_SECONDS);
	}

	setVolume(decibels: number): void {
		this.volumeDb = decibels;
		this.applyMaster();
	}

	/** Follows the node graph: extra gain on the way out, or null for no way out at all. */
	setRoute(gainDb: number | null): void {
		if (gainDb === this.routeGainDb) return;
		this.routeGainDb = gainDb;
		this.applyMaster();
	}

	private masterGain(): number {
		return this.silent() ? 0 : decibelsToGain(this.volumeDb + this.routeGainDb!);
	}

	/** Muted, or wired to no output in the node graph. */
	private silent(): boolean {
		return this.routeGainDb === null || this.volumeDb <= VOLUME_MIN_DB;
	}

	private applyMaster(): void {
		if (this.ready) this.ready.master.gain.setTargetAtTime(this.masterGain(), this.ready.context.currentTime, SMOOTHING_SECONDS);
	}

	setLevelMatched(on: boolean): void {
		this.levelMatched = on;
		this.applyEq(true);
	}

	showSpectrum(on: boolean): void {
		this.spectrumShown = on;
		try {
			localStorage.setItem(SPECTRUM_STORAGE_KEY, String(on));
		} catch {
			// Without storage the choice lasts until the tab closes.
		}
	}

	/** Changes what the EQ does. A new preset crossfades in, and the same one updates in place. */
	setEq(eq: PlayingEq | null): void {
		this.eq = eq;
		this.applyEq(false);
	}

	async chooseOutput(id: string): Promise<void> {
		this.outputId = id;
		if (!this.ready) return;
		try {
			await (this.ready.context as AudioContext & { setSinkId(id: string): Promise<void> }).setSinkId(id);
		} catch {
			this.error = "That output isn't available";
			this.outputId = '';
		}
	}

	/** Writes the live spectrum at each of `frequencies` into `levels`, in dBFS per sixth of an
	 *  octave. False when nothing plays. Runs every frame, so it allocates nothing once a graph's
	 *  frequencies have a reader. */
	spectrum(frequencies: Float64Array, levels: Float32Array): boolean {
		if (!this.ready || !this.playing) return false;
		if (this.silent()) {
			levels.fill(-Infinity);
			return true;
		}
		const { analyser, context } = this.ready;
		if (this.bins.length !== analyser.frequencyBinCount) this.bins = new Float32Array(analyser.frequencyBinCount);
		analyser.getFloatFrequencyData(this.bins);
		let reader = this.spectrumReaders.get(frequencies);
		if (!reader) {
			reader = new SpectrumReader(spectrumPlan(frequencies, analyser.frequencyBinCount, context.sampleRate));
			this.spectrumReaders.set(frequencies, reader);
		}
		reader.read(this.bins, levels);
		return true;
	}
	private bins = new Float32Array(0);
	/** A reader per graph width, since each plans its own bins. */
	private spectrumReaders = new WeakMap<Float64Array, SpectrumReader>();

	/** The outputs the browser lists. Their names stay hidden until a site has microphone access,
	 *  so they're numbered instead. */
	async listOutputs(): Promise<void> {
		if (!this.canPickOutput || !navigator.mediaDevices?.enumerateDevices) return;
		const devices = await navigator.mediaDevices.enumerateDevices();
		this.outputs = devices
			.filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default' && device.deviceId !== '')
			.map((device, index) => ({ id: device.deviceId, label: device.label || `Output ${index + 1}` }));
	}

	private start(): Promise<Engine> {
		this.engine ??= this.build().then((engine) => {
			this.ready = engine;
			this.applyEq(true);
			if (this.outputId) void this.chooseOutput(this.outputId);
			return engine;
		});
		return this.engine;
	}

	private async build(): Promise<Engine> {
		const context = new AudioContext({ latencyHint: 'interactive' });
		await context.audioWorklet.addModule(eqProcessorUrl);
		const input = context.createGain();
		const mix = context.createGain();
		const master = context.createGain();
		master.gain.value = this.masterGain();
		const analyser = context.createAnalyser();
		analyser.fftSize = FFT_SIZE;
		analyser.smoothingTimeConstant = ANALYSER_SMOOTHING;
		const chain = (): Chain => {
			const eq = new AudioWorkletNode(context, 'eq', { outputChannelCount: [2] });
			const gain = context.createGain();
			gain.gain.value = 0;
			input.connect(eq).connect(gain).connect(mix);
			return { eq, gain };
		};
		const chains: [Chain, Chain] = [chain(), chain()];
		mix.connect(analyser);
		mix.connect(master).connect(context.destination);
		return { context, input, chains, master, analyser };
	}

	private chainGain(eq: PlayingEq | null): number {
		if (!eq) return 1;
		const levelMatch = this.levelMatched ? -loudnessChangeDb(eq.filters, eq.preamp) : 0;
		return decibelsToGain(eq.preamp + levelMatch);
	}

	private coefficients(eq: PlayingEq | null, sampleRate: number): number[] {
		return (eq?.filters ?? []).flatMap((filter) => coefficientsOf(filter, sampleRate));
	}

	/** Sends the EQ to the audio. Only a different preset crossfades, unless `inPlace` says the
	 *  same chain should just take the new settings. */
	private applyEq(inPlace: boolean): void {
		if (!this.ready) return;
		const { context, chains } = this.ready;
		const key = this.eq?.key ?? OFF_KEY;
		const now = context.currentTime;
		const crossfade = !inPlace && key !== this.eqKey;
		this.eqKey = key;
		if (crossfade) {
			chains[this.activeChain].gain.gain.setTargetAtTime(0, now, CROSSFADE_SECONDS / 3);
			this.activeChain = 1 - this.activeChain;
		}
		const chain = chains[this.activeChain];
		chain.eq.port.postMessage({ coefficients: this.coefficients(this.eq, context.sampleRate) });
		chain.gain.gain.setTargetAtTime(this.chainGain(this.eq), now, (crossfade ? CROSSFADE_SECONDS : SMOOTHING_SECONDS) / 3);
	}

	private async buffer(engine: Engine): Promise<AudioBuffer | null> {
		const source = this.source;
		if (source.kind === 'file') return this.files.find((each) => each.name === source.name)?.buffer ?? null;
		if (source.kind === 'track') return null;
		if (source.id === 'tone') return null;
		let buffer = this.samples.get(source.id);
		if (!buffer) {
			const { context } = engine;
			buffer = source.id === 'demo' ? await demoLoop(context.sampleRate) : source.id === 'pink' ? pinkNoise(context) : sineSweep(context);
			this.samples.set(source.id, buffer);
		}
		return buffer;
	}

	private bufferLength(): number {
		return this.sourceNode instanceof AudioBufferSourceNode ? (this.sourceNode.buffer?.duration ?? 0) : 0;
	}

	private async connectSource(engine: Engine): Promise<void> {
		if (this.source.kind === 'track') return this.playTrack(engine, this.source.id);
		const buffer = await this.buffer(engine);
		this.stopSource();
		const { context } = engine;
		let node: AudioScheduledSourceNode;
		if (buffer) {
			const player = context.createBufferSource();
			player.buffer = buffer;
			player.loop = true;
			node = player;
			player.start(0, this.offsetSeconds % buffer.duration);
		} else {
			const oscillator = context.createOscillator();
			oscillator.frequency.value = this.toneHz;
			const level = context.createGain();
			level.gain.value = TONE_LEVEL;
			oscillator.connect(level);
			node = oscillator;
			level.connect(engine.input);
			oscillator.start();
		}
		if (buffer) node.connect(engine.input);
		this.startedAt = context.currentTime;
		this.sourceNode = node;
	}

	private async playTrack(engine: Engine, id: string): Promise<void> {
		const files = this.trackFiles[id];
		if (!files) throw new Error("that track isn't uploaded");
		const file = this.lossless ? files.lossless : files.lossy;
		this.stopSource();
		this.trackAudio ??= this.trackAudioFor(engine);
		const { element } = this.trackAudio;
		const url = trackUrl(file);
		if (element.src !== url) element.src = url;
		element.currentTime = this.offsetSeconds;
		await element.play();
	}

	private trackAudioFor(engine: Engine): { element: HTMLAudioElement; node: MediaElementAudioSourceNode } {
		const element = new Audio();
		// Without CORS the browser hands the EQ silence from a track on another domain.
		element.crossOrigin = 'anonymous';
		element.preload = 'auto';
		element.addEventListener('ended', () => this.playNextTrack());
		const node = engine.context.createMediaElementSource(element);
		node.connect(engine.input);
		return { element, node };
	}

	/** At a track's end, the next uploaded one plays, back to the first after the last. */
	private playNextTrack(): void {
		if (this.source.kind !== 'track') return;
		const ids = this.tracks.map((track) => track.id);
		const next = ids[(ids.indexOf(this.source.id) + 1) % ids.length];
		if (next) this.choose({ kind: 'track', id: next });
	}

	private stopSource(): void {
		this.trackAudio?.element.pause();
		if (!this.sourceNode) return;
		this.sourceNode.stop();
		this.sourceNode.disconnect();
		this.sourceNode = null;
	}
}
