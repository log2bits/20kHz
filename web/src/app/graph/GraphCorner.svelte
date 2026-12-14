<script lang="ts">
	// A graph's controls floating over its top right: a download button that saves the graph as a
	// picture, after any the graph adds. The mode, which picks what the graph draws against, is in
	// the frame's header. The live spectrum's switch is in the player.
	import Popover from '../ui/Popover.svelte';
	import Icon from '../ui/Icon.svelte';
	import { savePng, saveSvg } from '../../lib/imageExport';
	import type { Snippet } from 'svelte';

	let {
		plot,
		filename,
		before,
	}: { plot: HTMLElement | null; filename: string; before?: Snippet } = $props();

	const SAVE_WIDTH = 220;

	let saveButton = $state<HTMLButtonElement | null>(null);
	let saveOpen = $state(false);
</script>

<div class="graph-corner inline">
	{@render before?.()}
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
