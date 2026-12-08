<script lang="ts">
	// What sits on the plot's top right corner: the ear-shift smoothing switch, and the menu to
	// save the graph as a picture. It's on the plot so the graph reaches the top of the window,
	// and a saved picture leaves it out.
	import EarShiftSwitch from './EarShiftSwitch.svelte';
	import ImageMenu from './ImageMenu.svelte';

	let { plot, filename }: { plot: HTMLElement | null; filename: string } = $props();
</script>

<div class="graph-corner">
	<EarShiftSwitch />
	<ImageMenu {plot} {filename} />
</div>

<style>
	.graph-corner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 4px 4px 4px 8px;
		border-radius: 6px;
		background: var(--surface-0);
	}
</style>
