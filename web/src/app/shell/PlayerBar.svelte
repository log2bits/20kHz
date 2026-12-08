<script lang="ts">
	// The bar along the bottom for hearing the EQ: what plays into it, which preset is on, and
	// where the sound goes. Library and EQ both have it, and it keeps playing between them.
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Select, { type ChoiceGroup } from '../ui/Select.svelte';
	import Slider from '../ui/Slider.svelte';
	import Switch from '../ui/Switch.svelte';
	import { SAMPLES, sweepFrequencyAt } from '../../lib/audio/samples';
	import { frequencyText } from '../../lib/numberText';
	import { VOLUME_MAX_DB, VOLUME_MIN_DB, type Player, type Source } from '../../lib/audio/player.svelte';

	/** The preset on now, with ways to step through the list. Null when there's no EQ to play. */
	export interface PlayingPreset {
		name: string;
		/** Its number in the list, for the keys that pick it. */
		number: number | null;
		previous: (() => void) | null;
		next: (() => void) | null;
	}

	let { player, preset }: { player: Player; preset: PlayingPreset | null } = $props();

	const ADD_FILE = 'add-file';
	const TONE_MIN_HZ = 20;
	const TONE_MAX_HZ = 20000;
	const DEFAULT_OUTPUT = '';

	let fileInput = $state<HTMLInputElement | null>(null);
	/** Redrawn every frame while playing, for the sweep's frequency and a file's time. */
	let now = $state(0);

	const sourceValue = $derived(player.source.kind === 'file' ? `file:${player.source.name}` : `${player.source.kind}:${player.source.id}`);
	const sourceChoices = $derived<ChoiceGroup[]>([
		{ group: 'Built in', choices: SAMPLES.map((sample) => ({ value: `sample:${sample.id}`, label: sample.name })) },
		...(player.tracks.length > 0 ? [{ group: 'Music', choices: player.tracks.map((track) => ({ value: `track:${track.id}`, label: `${track.title}, ${track.artist}` })) }] : []),
		{ group: 'Your sounds', choices: [...player.files.map((file) => ({ value: `file:${file.name}`, label: file.name })), { value: ADD_FILE, label: 'Add a sound file...' }] },
	]);
	const outputChoices = $derived([{ value: DEFAULT_OUTPUT, label: 'Default output' }, ...player.outputs.map((output) => ({ value: output.id, label: output.label }))]);

	$effect(() => {
		void player.loadTracks();
	});

	$effect(() => {
		if (!player.playing) return;
		let frame = requestAnimationFrame(function tick() {
			now = player.elapsed();
			frame = requestAnimationFrame(tick);
		});
		return () => cancelAnimationFrame(frame);
	});

	function chooseSource(value: string) {
		if (value === ADD_FILE) {
			fileInput?.click();
			return;
		}
		const [kind, ...rest] = value.split(':');
		const name = rest.join(':');
		player.choose(kind === 'file' ? { kind: 'file', name } : kind === 'track' ? { kind: 'track', id: name } : ({ kind: 'sample', id: name } as Source));
	}

	function clock(seconds: number): string {
		const whole = Math.floor(seconds);
		return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
	}

	const fileLength = $derived(player.source.kind === 'file' ? (player.files.find((file) => player.source.kind === 'file' && file.name === player.source.name)?.buffer.duration ?? 0) : 0);
</script>

<div class="player-bar" role="region" aria-label="Player">
	<button class="play" aria-label={player.playing ? 'Pause' : 'Play'} title={player.playing ? 'Pause (Space)' : 'Play (Space)'} onclick={() => player.toggle()}>
		<Icon name={player.playing ? 'pause' : 'play'} size={14} />
	</button>
	<div class="source">
		<Select value={sourceValue} choices={sourceChoices} ariaLabel="What plays" onchange={chooseSource} />
	</div>
	<span class="source-detail numbers">
		{#if player.source.kind === 'sample' && player.source.id === 'tone'}
			<NumberInput value={player.toneHz} label="Tone frequency" unit="Hz" onchange={(text) => player.setTone(Math.min(TONE_MAX_HZ, Math.max(TONE_MIN_HZ, Number(text) || player.toneHz)))} />
		{:else if player.source.kind === 'sample' && player.source.id === 'sweep'}
			{player.playing ? frequencyText(sweepFrequencyAt(now)) : ''}
		{:else if player.source.kind === 'file'}
			{clock(now)} / {clock(fileLength)}
		{:else if player.source.kind === 'track'}
			{clock(now)} / {clock(player.track?.seconds ?? 0)}
		{/if}
	</span>

	<div class="preset">
		{#if preset}
			<button class="bare-icon" aria-label="Previous preset" title="Previous preset" disabled={!preset.previous} onclick={() => preset.previous?.()}><Icon name="previous" size={13} /></button>
			<span class="preset-name" class:off={!player.eqOn} title={player.eqOn ? `Playing ${preset.name}` : 'The EQ is off, so the sound plays untouched (0)'}>
				{#if player.eqOn}
					{#if preset.number !== null}<span class="numbers number">{preset.number}</span>{/if}{preset.name}
				{:else}
					EQ off
				{/if}
			</span>
			<button class="bare-icon" aria-label="Next preset" title="Next preset" disabled={!preset.next} onclick={() => preset.next?.()}><Icon name="next" size={13} /></button>
		{:else}
			<span class="preset-name off">No EQ yet</span>
		{/if}
		<Switch checked={player.eqOn} label="EQ on" onchange={(on) => (player.eqOn = on)} />
	</div>

	<div class="toggles">
		<Switch checked={player.levelMatched} label="Level matched" onchange={(on) => player.setLevelMatched(on)}>
			<span title="Turns each preset down by how much louder it makes things, so the louder one doesn't win by being louder">Level matched</span>
		</Switch>
		<Switch checked={player.spectrumShown} label="Live spectrum" onchange={(on) => player.showSpectrum(on)}>
			<span title="Draws what's playing on the graph, after the EQ">Spectrum</span>
		</Switch>
	</div>

	<div class="volume" title="Volume">
		<Icon name="volume" size={14} />
		<Slider value={player.volumeDb} min={VOLUME_MIN_DB} max={VOLUME_MAX_DB} label="Volume" onchange={(decibels) => player.setVolume(decibels)} />
	</div>

	<div class="output">
		{#if player.canPickOutput}
			<Select value={player.outputId} choices={outputChoices} ariaLabel="Output" title="Where the sound goes" onchange={(id) => void player.chooseOutput(id)} />
		{:else}
			<span class="note" title="This browser can't send sound to a chosen output, so it plays through the system's default">Default output</span>
		{/if}
	</div>
	{#if player.error}<span class="note problem error">{player.error}</span>{/if}

	<input
		bind:this={fileInput}
		type="file"
		accept="audio/*"
		multiple
		hidden
		onchange={(event) => {
			void player.addFiles([...(event.currentTarget.files ?? [])]);
			event.currentTarget.value = '';
		}}
	/>
</div>

<svelte:window
	onfocus={() => void player.listOutputs()}
	onkeydown={(event) => {
		const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(event.target.tagName));
		if (event.key === ' ' && !typing && !event.repeat) {
			event.preventDefault();
			player.toggle();
		}
	}}
/>

<style>
	.player-bar {
		height: var(--player-height);
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-6);
		padding: 0 var(--space-5);
		border-top: 1px solid var(--line-soft);
		background: var(--surface-1);
		font-size: var(--size-small);
	}
	.play {
		width: 30px;
		height: 30px;
		flex: none;
		display: grid;
		place-items: center;
		margin-right: calc(var(--space-4) - var(--space-6));
		border: 0;
		border-radius: 50%;
		background: var(--text-main);
		color: var(--surface-0);
	}
	.play:hover {
		background: var(--accent);
		color: var(--on-accent);
	}
	.source {
		width: 190px;
		flex: none;
	}
	.source-detail {
		width: 84px;
		flex: none;
		margin-left: calc(var(--space-3) - var(--space-6));
		color: var(--text-quiet);
	}
	.preset {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
	}
	.preset-name {
		min-width: 0;
		max-width: 260px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-main);
		font-size: var(--size-body);
		text-align: center;
	}
	.preset-name.off {
		color: var(--text-quiet);
	}
	.number {
		margin-right: var(--space-3);
		color: var(--text-quiet);
	}
	.preset :global(.switch) {
		margin-left: var(--space-4);
	}
	.toggles {
		flex: none;
		display: flex;
		gap: var(--space-6);
		color: var(--text-quiet);
	}
	.volume {
		width: 120px;
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-4);
		color: var(--text-quiet);
	}
	.output {
		width: 150px;
		flex: none;
	}
	.error {
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
