<script lang="ts">
	// The strip above a graph: whether curves are drawn as measured or as most hear them, and
	// the menu to save the graph as a picture. It sits above the plot, so nothing covers a curve.
	import HeardViewSwitch from './HeardViewSwitch.svelte';
	import ImageMenu from './ImageMenu.svelte';

	let { plot, filename }: { plot: HTMLElement | null; filename: string } = $props();
</script>

<div class="graph-bar">
	<HeardViewSwitch />
	<ImageMenu {plot} {filename} />
</div>

<style>
	.graph-bar {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 36px;
		padding: 4px 4px 4px 12px;
	}
	/* In Raw there's no switch, and the menu stays on the right. */
	.graph-bar > :global(:last-child) {
		margin-left: auto;
	}
</style>
