// Plays a sound through the EQ: a test track or the user's own file, into two EQ chains
// that crossfade when the preset changes, then the output. There's no volume of its own, since
// level matching evens out the presets and the system volume does the rest. The live spectrum
// listens before the route's gain, so it shows the sound itself. Nothing starts until the first press of play, since browsers only allow
// sound after a click.

import eqProcessorUrl from '../../workers/eqProcessor.ts?worker&url';
import { coefficientsOf, responseDb } from '../biquad.ts';
import { loudnessChangeDb } from '../loudness.ts';
import type { Filter } from '../types';
import { TRACKS, loadTrackFiles, trackUrl, type TrackFiles } from './tracks.ts';
import { SpectrumTap } from './spectrum.ts';

export type Source = { kind: 'track'; id: string } | { kind: 'file'; name: string };

/** What the EQ does. Null plays the sound untouched. */
export interface PlayingEq {
	/** Which preset, so a change to the same one updates in place and a new one crossfades. */
	key: string;
	filters: Filter[];
	preamp: number;
}

export interface AudioStats {
	state: AudioContextState;
	sampleRate: number;
	/** The context's own latency plus the output device's, where the browser reports it. */
	latencySeconds: number;
	filters: number;
}

export interface Output {
	id: string;
	label: string;
}

const CROSSFADE_SECONDS = 0.01;
/** Under a tenth of a second at 48 kHz, so the spectrum keeps up with the beat, with bins 11.7 Hz apart. */
const SPECTRUM_FFT_SIZE = 4096;
/** Before the audio starts, the spectrum's window is timed at this rate. */
const FALLBACK_SAMPLE_RATE = 48000;
/** Gain changes ramp over this, so they don't zipper. */
const SMOOTHING_SECONDS = 0.02;
const OFF_KEY = 'off';
/** What plays until something else is picked. */
const DEFAULT_SOURCE: Source = { kind: 'track', id: 'september' };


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
	/** What the live spectrum reads, after the EQ. */
	tap: SpectrumTap;
	/** The same, before the EQ, for Blind ranking. */
	tapBefore: SpectrumTap;
}

export class Player {
	playing = $state(false);
	source = $state<Source>(DEFAULT_SOURCE);
	/** The user's own sounds, decoded, by name. */
	files = $state.raw<{ name: string; buffer: AudioBuffer }[]>([]);
	/** Turns each preset down by what it adds, so the louder one doesn't win. */
	levelMatched = $state(true);
	/** Off plays the sound untouched, to hear what the EQ changes. */
	eqOn = $state(true);
	/** Draws what's playing on the graphs, after the EQ. */
	spectrumShown = $state(true);
	/** Draws the spectrum of the sound before the EQ, so it can't tell presets apart. Blind
	 *  ranking turns it on while it plays. */
	spectrumBeforeEq = $state(false);
	outputs = $state<Output[]>([]);
	/** Empty for the system's default output. */
	outputId = $state('');
	/** Set once something has played, so a paused spectrum stays up to look at. */
	private hasPlayed = $state(false);
	/** Reads the spectrum for a graph each frame, or null when there's nothing to draw. Paused,
	 *  the graph holds the last frame. */
	readonly liveSpectrum = $derived(
		this.spectrumShown && this.hasPlayed ? {
					read: (frequencies: Float64Array, levels: Float32Array) => this.spectrum(frequencies, levels),
					paused: !this.playing,
					windowSeconds: this.spectrumWindowSeconds(),
					eqChanges: () => this.eqChanges,
					eqResponse: (frequencies: Float64Array, out: Float32Array) => this.eqResponseDb(frequencies, out),
				} : null,
	);
	readonly canPickOutput = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
	error = $state('');

	/** Gain nodes on the player's way out, or null when it isn't wired to an output and stays
	 *  silent. */
	private routeGainDb: number | null = 0;
	private engine: Promise<Engine> | null = null;
	private ready: Engine | null = null;
	private eq: PlayingEq | null = null;
	/** Counts changes to what the EQ does, so a paused spectrum knows to redraw. */
	private eqChanges = 0;
	private activeChain = 0;
	private eqKey = OFF_KEY;
	private sourceNode: AudioBufferSourceNode | null = null;
	/** Which test tracks are uploaded, by id. */
	trackFiles = $state<Record<string, TrackFiles>>({});
	/** The uploaded tracks, in the list's order, with their files. */
	readonly tracks = $derived(TRACKS.flatMap((track) => (this.trackFiles[track.id] ? [{ ...track, ...this.trackFiles[track.id] }] : [])));
	/** The test track playing, or null for any other sound. */
	readonly track = $derived(this.source.kind === 'track' ? (this.tracks.find((track) => this.source.kind === 'track' && track.id === this.source.id) ?? null) : null);
	/** Tracks stream as FLAC rather than AAC. */
	lossless = $state(false);
	/** Streams test tracks. One for good, since an element can only feed one source node. */
	private trackAudio: { element: HTMLAudioElement; node: MediaElementAudioSourceNode } | null = null;
	/** Where in the sound play stopped, so it picks up from there. Reactive, so a seek while
	 *  paused shows on the scrubber. */
	private offsetSeconds = $state(0);
	private startedAt = 0;

	async play(): Promise<void> {
		try {
			const engine = await this.start();
			await engine.context.resume();
			await this.connectSource(engine);
			this.playing = true;
			this.hasPlayed = true;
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
		if (!this.ready || !this.playing) return this.offsetSeconds;
		if (this.source.kind === 'track' && this.trackAudio) return this.trackAudio.element.currentTime;
		const length = this.bufferLength();
		const seconds = this.offsetSeconds + this.ready.context.currentTime - this.startedAt;
		return length ? seconds % length : seconds;
	}

	/** How long the sound playing is in seconds, or null before it's known. */
	length(): number | null {
		const source = this.source;
		if (source.kind === 'track') return this.track?.seconds ?? null;
		return this.files.find((file) => file.name === source.name)?.buffer.duration ?? null;
	}

	/** Jumps to `seconds` into the sound. Paused, it's where play picks up. */
	seek(seconds: number): void {
		this.offsetSeconds = seconds;
		if (!this.playing || !this.ready) return;
		if (this.source.kind === 'track' && this.trackAudio) this.trackAudio.element.currentTime = seconds;
		else void this.connectSource(this.ready);
	}

	/** Moves `seconds` forward, or back when negative, staying inside the sound. */
	skip(seconds: number): void {
		const length = this.length();
		if (length === null) return;
		this.seek(Math.min(Math.max(0, this.elapsed() + seconds), length));
	}

	/** Switches tracks between FLAC and AAC, carrying on from the same spot. */
	setLossless(on: boolean): void {
		this.lossless = on;
		if (this.source.kind !== 'track' || !this.trackAudio) return;
		if (this.playing && this.ready) {
			this.offsetSeconds = this.trackAudio.element.currentTime;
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
		if (this.source.kind === 'file' && this.source.name === name) this.choose(DEFAULT_SOURCE);
	}

	/** Follows the node graph: extra gain on the way out, or null for no way out at all. */
	setRoute(gainDb: number | null): void {
		if (gainDb === this.routeGainDb) return;
		this.routeGainDb = gainDb;
		this.applyMaster();
	}

	private masterGain(): number {
		return this.silent() ? 0 : decibelsToGain(this.routeGainDb!);
	}

	/** Wired to no output in the node graph. */
	private silent(): boolean {
		return this.routeGainDb === null;
	}

	private applyMaster(): void {
		if (this.ready) this.ready.master.gain.setTargetAtTime(this.masterGain(), this.ready.context.currentTime, SMOOTHING_SECONDS);
	}

	setLevelMatched(on: boolean): void {
		this.levelMatched = on;
		this.eqChanges++;
		this.applyEq(true);
	}

	showSpectrum(on: boolean): void {
		this.spectrumShown = on;
	}

	/** Changes what the EQ does. A new preset crossfades in, and the same one updates in place. */
	/** The audio engine's numbers for the performance panel, or null before anything has played. */
	get audioStats(): AudioStats | null {
		if (!this.ready) return null;
		const { context } = this.ready;
		return {
			state: context.state,
			sampleRate: context.sampleRate,
			latencySeconds: context.baseLatency + (context.outputLatency || 0),
			filters: this.eq?.filters.length ?? 0,
		};
	}

	setEq(eq: PlayingEq | null): void {
		this.eq = eq;
		this.eqChanges++;
		this.applyEq(false);
	}

	/** What the EQ does at each of `frequencies`, in dB, its gain and level match included, as
	 *  the spectrum hears it. */
	eqResponseDb(frequencies: Float64Array, out: Float32Array): void {
		const eq = this.eq;
		if (!eq || this.spectrumBeforeEq) {
			out.fill(0);
			return;
		}
		const sampleRate = this.ready?.context.sampleRate ?? FALLBACK_SAMPLE_RATE;
		const gain = eq.preamp + (this.levelMatched ? -loudnessChangeDb(eq.filters, eq.preamp) : 0);
		const chain = eq.filters.map((filter) => coefficientsOf(filter, sampleRate));
		for (let point = 0; point < frequencies.length; point++) {
			let level = gain;
			for (const coefficients of chain) level += responseDb(coefficients, frequencies[point], sampleRate);
			out[point] = level;
		}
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
	/** How long the analyser's FFT window lasts. */
	private spectrumWindowSeconds(): number {
		return SPECTRUM_FFT_SIZE / (this.ready?.context.sampleRate ?? FALLBACK_SAMPLE_RATE);
	}

	spectrum(frequencies: Float64Array, levels: Float32Array): boolean {
		if (!this.ready || !this.playing) return false;
		if (this.silent()) {
			levels.fill(-Infinity);
			return true;
		}
		(this.spectrumBeforeEq ? this.ready.tapBefore : this.ready.tap).read(frequencies, levels);
		return true;
	}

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
		analyser.fftSize = SPECTRUM_FFT_SIZE;
		// The drawing averages over time itself, by frequency.
		analyser.smoothingTimeConstant = 0;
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
		const analyserBefore = context.createAnalyser();
		analyserBefore.fftSize = SPECTRUM_FFT_SIZE;
		analyserBefore.smoothingTimeConstant = 0;
		input.connect(analyserBefore);
		return { context, input, chains, master, tap: new SpectrumTap(analyser), tapBefore: new SpectrumTap(analyserBefore) };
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

	private buffer(): AudioBuffer | null {
		const source = this.source;
		return source.kind === 'file' ? (this.files.find((each) => each.name === source.name)?.buffer ?? null) : null;
	}

	private bufferLength(): number {
		return this.sourceNode?.buffer?.duration ?? 0;
	}

	private async connectSource(engine: Engine): Promise<void> {
		if (this.source.kind === 'track') return this.playTrack(engine, this.source.id);
		const buffer = this.buffer();
		this.stopSource();
		if (!buffer) return;
		const { context } = engine;
		const node = context.createBufferSource();
		node.buffer = buffer;
		node.loop = true;
		node.start(0, this.offsetSeconds % buffer.duration);
		node.connect(engine.input);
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
