<script lang="ts">
	// What's playing, at the bottom of the left panel: its cover and name, a scrubber with the
	// time at each end, then the play controls between the live spectrum switch and where the
	// sound goes. The name opens the list of everything that can play.
	// Previous and next step through the playing sound's own group, so tracks go to tracks and
	// files to files. Space plays and pauses, and the left and right arrows skip 5 seconds.
	import { untrack } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import Slider from '../ui/Slider.svelte';
	import SoundPicker from './SoundPicker.svelte';
	import OutputPicker from './OutputPicker.svelte';
	import { keyOf, soundsOf, stepped } from '../../lib/audio/soundList';
	import type { Player } from '../../lib/audio/player.svelte';
	import { clock } from './clock';
	import { playbackPosition, SKIP_SECONDS } from './playbackPosition.svelte';

	let { player }: { player: Player } = $props();

	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'];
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

<div class="player-dock stack" bind:this={dock} role="region" aria-label="Player">
	<button class="now list-row" class:hovered={pickerOpen} onclick={() => (pickerOpen = !pickerOpen)}>
		{#if sound?.cover}
			<img class="art" src={sound.cover} alt="" />
		{:else}
			<span class="art icon"><Icon name={sound?.icon ?? 'music'} size={16} /></span>
		{/if}
		<span class="words">
			<span class="name">{sound?.title ?? ''}</span>
			<span class="artist">{sound?.subtitle ?? ''}</span>
		</span>
		<Icon name="selector" size={14} />
	</button>

	{#if length}
		<div class="scrubber">
			<Slider value={Math.min(now, length)} min={0} max={length} step={SCRUB_STEP_SECONDS} label="Position" onchange={(seconds) => player.seek(seconds)} />
			<div class="times numbers">
				<span>{clock(now)}</span>
				<span>{clock(length)}</span>
			</div>
		</div>
	{/if}

	<div class="controls inline">
		<button class="control square" class:quiet={!player.spectrumShown} class:picked={player.spectrumShown} aria-pressed={player.spectrumShown} aria-label="Live spectrum" title="Live spectrum of the audio after the EQ" onclick={() => player.showSpectrum(!player.spectrumShown)}><Icon name="wave" size={16} /></button>
		<span class="transport inline">
			<button class="control quiet square" aria-label="Previous" onclick={() => step(-1)}><Icon name="previous" size={14} /></button>
			<button class="control square play" aria-label={player.playing ? 'Pause' : 'Play'} onclick={() => player.toggle()}>
				<Icon name={player.playing ? 'pause' : 'play'} size={16} />
			</button>
			<button class="control quiet square" aria-label="Next" onclick={() => step(1)}><Icon name="next" size={14} /></button>
		</span>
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
	/* The player at the foot of a panel: what plays, where it's at, and the buttons. */
	.player-dock {
		flex: none;
	}
	.now {
		color: var(--text-quiet);
		font: inherit;
	}
	.art {
		width: 44px;
		height: 44px;
		flex: none;
		border-radius: var(--radius-control);
		object-fit: cover;
	}
	.art.icon {
		display: grid;
		place-items: center;
		background: var(--surface-2);
	}
	/* The title over the artist, each cut short with an ellipsis when it's long. */
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		text-align: left;
	}
	.words span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		color: var(--text-main);
	}
	.artist {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	/* The times sit under each end of the bar, so they never wrap. */
	.times {
		display: flex;
		justify-content: space-between;
		padding: 0 var(--inset);
		color: var(--text-quiet);
		font-size: var(--size-small);
		white-space: nowrap;
	}
	/* The spectrum switch and the output at the ends, the play buttons in the middle. */
	.controls {
		justify-content: space-between;
	}
	.transport {
		gap: var(--gap);
	}
	.play {
		width: 40px;
		min-height: 40px;
		justify-content: center;
		padding: 0;
	}
	.note {
		margin: 0;
	}
</style>
