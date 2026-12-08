<script lang="ts">
	// The bar along the bottom for hearing the EQ: which preset is on, level matching, the
	// spectrum, the volume and where the sound goes. What plays is in the player dock in the left
	// panel. Library and EQ both have it, and it keeps playing between them.
	import Icon from '../ui/Icon.svelte';
	import Select from '../ui/Select.svelte';
	import Slider from '../ui/Slider.svelte';
	import Switch from '../ui/Switch.svelte';
	import { VOLUME_MAX_DB, VOLUME_MIN_DB, type Player } from '../../lib/audio/player.svelte';

	/** The preset on now, with ways to step through the list. Null when there's no EQ to play. */
	export interface PlayingPreset {
		name: string;
		/** Its number in the list, for the keys that pick it. */
		number: number | null;
		previous: (() => void) | null;
		next: (() => void) | null;
	}

	let { player, preset }: { player: Player; preset: PlayingPreset | null } = $props();

	const DEFAULT_OUTPUT = '';
	const outputChoices = $derived([{ value: DEFAULT_OUTPUT, label: 'Default output' }, ...player.outputs.map((output) => ({ value: output.id, label: output.label }))]);

	$effect(() => {
		void player.loadTracks();
	});
</script>

<div class="player-bar" role="region" aria-label="Sound settings">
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
