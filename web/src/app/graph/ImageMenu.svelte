<script lang="ts">
	// Saves a graph as a picture, from a "..." in its top right corner.
	import Menu from '../ui/Menu.svelte';
	import { savePng, saveSvg } from '../../lib/imageExport';

	let { plot, filename }: { plot: HTMLElement | null; filename: string } = $props();

	const items = $derived([
		{ label: 'Save as PNG', title: 'A picture of the graph as it looks now, at twice the size', disabled: !plot, run: () => plot && void savePng(plot, filename) },
		{ label: 'Save as SVG', title: 'The graph as a drawing you can scale and edit', disabled: !plot, run: () => plot && saveSvg(plot, filename) },
	]);
</script>

<div class="image-menu"><Menu label="Save the graph" {items} /></div>

<style>
	.image-menu {
		position: absolute;
		top: 16px;
		right: 16px;
		z-index: 2;
	}
</style>
