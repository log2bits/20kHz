<script lang="ts">
	// What's playing, at the bottom of the left panel: its cover, name, a scrubber, the play
	// controls and where the sound goes. The name opens the list of everything that can play.
	// Previous and next step through the playing sound's own group, so tracks go to tracks and
	// test sounds to test sounds. Space plays and pauses, and the left and right arrows skip 5 seconds.
	import { untrack } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Slider from '../ui/Slider.svelte';
	import SoundPicker from './SoundPicker.svelte';
	import OutputPicker from './OutputPicker.svelte';
	import { keyOf, soundsOf, stepped } from '../../lib/audio/soundList';
	import { sweepFrequencyAt } from '../../lib/audio/samples';
	import { frequencyText } from '../../lib/numberText';
	import type { Player } from '../../lib/audio/player.svelte';
	import { clock } from './clock';
	import { playbackPosition, SKIP_SECONDS } from './playbackPosition.svelte';

	let { player }: { player: Player } = $props();

	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'];
	const TONE_MIN_HZ = 20;
	const TONE_MAX_HZ = 20000;
	/** Scrubbing steps in tenths of a second, fine enough to feel smooth. */
	const SCRUB_STEP_SECONDS = 0.1;

	let dock = $state<HTMLElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	let pickerOpen = $state(false);
	const position = untrack(() => playbackPosition(player));
	const now = $derived(position.now);
	const length = $derived(position.length);

	const sounds = $derived(soundsOf(player));
	const sound = $derived(sounds.find((each) => each.key === keyOf(player.source)) ?? null);
	const isTone = $derived(player.source.kind === 'sample' && player.source.id === 'tone');
	const isSweep = $derived(player.source.kind === 'sample' && player.source.id === 'sweep');

	$effect(() => {
		void player.loadTracks();
	});

	function keyDown(event: KeyboardEvent) {
		const target = event.target;
		const typing = target instanceof HTMLElement && (target.isContentEditable || TYPING_TAGS.includes(target.tagName));
		if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
		if (event.key === ' ' && !event.repeat) player.toggle();
		else if (event.key === 'ArrowLeft') player.skip(-SKIP_SECONDS);
		else if (event.key === 'ArrowRight') player.skip(SKIP_SECONDS);
		else return;
		event.preventDefault();
	}

	function step(steps: number) {
		const next = stepped(sounds, player.source, steps);
		if (next) player.choose(next);
	}
</script>

<div class="player-dock" bind:this={dock} role="region" aria-label="Player">
	<button class="now" class:open={pickerOpen} onclick={() => (pickerOpen = !pickerOpen)}>
		{#if sound?.cover}
			<img class="art" src={sound.cover} alt="" />
		{:else}
			<span class="art icon"><Icon name={sound?.icon ?? 'music'} size={16} /></span>
		{/if}
		<span class="words">
			<span class="name">{sound?.title ?? ''}</span>
			<span class="quiet">{isSweep && player.playing ? frequencyText(sweepFrequencyAt(now)) : (sound?.subtitle ?? '')}</span>
		</span>
		<Icon name="selector" size={14} />
	</button>

	{#if isTone}
		<div class="tone">
			<NumberInput value={player.toneHz} label="Tone frequency" unit="Hz" onchange={(text) => player.setTone(Math.min(TONE_MAX_HZ, Math.max(TONE_MIN_HZ, Number(text) || player.toneHz)))} />
		</div>
	{:else if length}
		<Slider value={Math.min(now, length)} min={0} max={length} step={SCRUB_STEP_SECONDS} label="Position" onchange={(seconds) => player.seek(seconds)} />
	{/if}

	<div class="controls">
		<span class="numbers quiet time">{length ? clock(now) : ''}</span>
		<button class="bare-icon" aria-label="Previous" onclick={() => step(-1)}><Icon name="previous" size={14} /></button>
		<button class="bare-icon" aria-label="Back {SKIP_SECONDS} seconds" title="Back {SKIP_SECONDS} s (Left arrow)" disabled={!length} onclick={() => player.skip(-SKIP_SECONDS)}><Icon name="back" size={14} /></button>
		<button class="play" aria-label={player.playing ? 'Pause' : 'Play'} onclick={() => player.toggle()}>
			<Icon name={player.playing ? 'pause' : 'play'} size={14} />
		</button>
		<button class="bare-icon" aria-label="Forward {SKIP_SECONDS} seconds" title="Forward {SKIP_SECONDS} s (Right arrow)" disabled={!length} onclick={() => player.skip(SKIP_SECONDS)}><Icon name="forward" size={14} /></button>
		<button class="bare-icon" aria-label="Next" onclick={() => step(1)}><Icon name="next" size={14} /></button>
		<span class="numbers quiet time end">{length ? clock(length) : ''}</span>
		<OutputPicker {player} />
	</div>
	{#if player.error}<p class="note problem">{player.error}</p>{/if}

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

<svelte:window onfocus={() => void player.listOutputs()} onkeydown={keyDown} />

<SoundPicker {player} bind:open={pickerOpen} anchor={dock} onaddfile={() => fileInput?.click()} />

<style>
	.player-dock {
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 12px 12px;
		border-top: 1px solid var(--line-soft);
		background: var(--surface-1);
		font-size: var(--size-body);
	}
	.now {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: -4px -6px 0;
		padding: 4px 6px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-quiet);
		font: inherit;
		text-align: left;
	}
	.now:hover,
	.now.open {
		background: var(--surface-hover);
	}
	.art {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: 4px;
		object-fit: cover;
	}
	.art.icon {
		display: grid;
		place-items: center;
		background: var(--field);
	}
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.words span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		color: var(--text-main);
	}
	.quiet {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.controls {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
	}
	.time {
		flex: 1;
	}
	.time.end {
		text-align: right;
	}
	.play {
		width: 30px;
		height: 30px;
		flex: none;
		display: grid;
		place-items: center;
		border: 0;
		border-radius: 50%;
		background: var(--text-main);
		color: var(--surface-0);
	}
	.play:hover {
		background: var(--accent);
		color: var(--on-accent);
	}
	.note {
		margin: 0;
	}
</style>
