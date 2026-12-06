<script lang="ts">
	// The Compare workspace's graph: every curve on the graph, a search preview over them, and
	// the legend that opens each curve's settings.
	import Graph from '../../components/Graph.svelte';
	import Legend from './Legend.svelte';
	import { compareScene, fittedDomain, type ShownPreview } from './scene';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { productName } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import type { Preview } from '../library/preview.svelte';

	/** The plot keeps a shape between these, filling the room it has. */
	const MIN_ASPECT = 1.3;
	const MAX_ASPECT = 2.6;
	/** Room the graph's axes take around the plot. */
	const AXES_PX = 60;

	let { library, sources, preview, compensations }: { library: Library; sources: Sources; preview: Preview; compensations: NamedCurve[] } = $props();

	let width = $state(0);
	let height = $state(0);

	const shown = $derived.by((): ShownPreview | null => {
		const current = preview.shown;
		if (!current) return null;
		const measurers = new Map(current.product.measurement_list.map((info) => [info.measurement, info.measurer || info.site]));
		return { name: productName(current.product), curves: current.curves, highlighted: preview.highlighted, backdrop: preview.backdrop, measurers };
	});
	const scene = $derived(compareScene(library, shown));
	const domain = $derived(fittedDomain(scene));
	const aspectRatio = $derived(height > AXES_PX ? Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, (width - AXES_PX) / (height - AXES_PX))) : MAX_ASPECT);
	const title = $derived(library.items.length === 0 ? 'Nothing on the graph yet' : `Comparing ${library.items.length} curves`);
</script>

<main class="compare" bind:clientWidth={width} bind:clientHeight={height}>
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={scene.series}
		bands={scene.bands}
		yDomain={domain}
		{aspectRatio}
		pickedId={library.selectedId}
		onPick={(id) => (library.selectedId = library.find(id) ? id : null)}
	/>
	<Legend {library} {sources} {compensations} preview={shown} />
	{#if library.items.length === 0 && !shown}
		<p class="empty">Search on the left and hover a headphone to see it here. The + adds it.</p>
	{/if}
</main>

<style>
	.compare {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		padding: 8px 12px 0 0;
		overflow: hidden;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 45%;
		transform: translateX(-50%);
		margin: 0;
		color: var(--text-quiet);
	}
</style>
