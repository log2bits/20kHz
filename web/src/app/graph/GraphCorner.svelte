<script lang="ts">
	// A graph's controls floating over its top right: on the EQ's graph a switch for the live
	// spectrum of what's playing, and a download button that saves the graph as a picture. The
	// mode, which picks what the graph draws against, is in the frame's header.
	import Popover from '../ui/Popover.svelte';
	import Icon from '../ui/Icon.svelte';
	import { savePng, saveSvg } from '../../lib/imageExport';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Snippet } from 'svelte';

	let {
		plot,
		filename,
		player,
		before,
	}: { plot: HTMLElement | null; filename: string; player?: Player; before?: Snippet } = $props();

	const SAVE_WIDTH = 220;

	let saveButton = $state<HTMLButtonElement | null>(null);
	let saveOpen = $state(false);
</script>

<div class="graph-corner inline">
	{@render before?.()}
	{#if player}
		<button class="control square" class:picked={player.spectrumShown} aria-pressed={player.spectrumShown} aria-label="Live spectrum" title="Live spectrum of the audio after the EQ" onclick={() => player.showSpectrum(!player.spectrumShown)}><Icon name="wave" size={16} /></button>
	{/if}
	<button bind:this={saveButton} class="control square" class:open={saveOpen} aria-label="Save the graph" title="Save the graph as a picture" onclick={() => (saveOpen = !saveOpen)}><Icon name="download" size={16} /></button>
</div>

<Popover bind:open={saveOpen} anchor={saveButton} side="below" label="Save the graph" width={SAVE_WIDTH} closable={false}>
	<div class="stack">
		<button class="list-row" disabled={!plot} title="A picture of the graph as it looks now, at twice the size" onclick={() => plot && void savePng(plot, filename)}><span class="label">Save as PNG</span></button>
		<button class="list-row" disabled={!plot} title="The graph as a drawing you can scale and edit" onclick={() => plot && saveSvg(plot, filename)}><span class="label">Save as SVG</span></button>
	</div>
</Popover>

<style>
	.list-row:disabled {
		color: var(--text-off);
	}
	.list-row :global(svg) {
		flex: none;
		color: var(--text-quiet);
	}
</style>
