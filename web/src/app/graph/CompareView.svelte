<script lang="ts">
	// The Compare workspace's graph: every curve on the graph, a search preview over them, and
	// the legend that opens each curve's settings.
	import Graph from '../../components/Graph.svelte';
	import Legend from './Legend.svelte';
	import { BASE_DOMAIN_DB, compareScene, fittedDomain, type ShownPreview } from './scene';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { productName } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind, NamedCurve } from '../../lib/types';
	import type { Preview } from '../library/preview.svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { deviceMode } from '../../lib/deviceMode.svelte';

	/** The plot area's width over its height, 20 Hz to 20 kHz against the dB range. It never
	 *  changes, so curves keep the same slopes at any window size. */
	const PLOT_ASPECT_RATIO = 1740 / 927;
	const RANGE_EASE_MS = 300;
	const EMPTY_NOUNS: Record<DeviceKind, string> = { over_ear: 'a headphone', iem: 'an in-ear' };

	let { library, sources, preview, compensations }: { library: Library; sources: Sources; preview: Preview; compensations: NamedCurve[] } = $props();

	const shown = $derived.by((): ShownPreview | null => {
		const current = preview.shown;
		if (!current) return null;
		const measurers = new Map(current.product.measurement_list.map((info) => [info.measurement, info.measurer || info.site]));
		return { name: productName(current.product), curves: current.curves, highlighted: preview.highlighted, backdrop: preview.backdrop, measurers };
	});
	const scene = $derived(compareScene(library, shown));
	/** Eases to a new range rather than jumping, since a preview can grow it on every hover. */
	const domain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		domain.target = fittedDomain(scene);
	});
	const title = $derived(library.items.length === 0 ? 'Nothing on the graph yet' : `Comparing ${library.items.length} curves`);
</script>

<main class="compare">
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={scene.series}
		bands={scene.bands}
		yDomain={domain.current}
		aspectRatio={PLOT_ASPECT_RATIO}
		pickedId={library.selectedId}
		onPick={(id) => (library.selectedId = library.find(id) ? id : null)}
	/>
	<Legend {library} {sources} {compensations} preview={shown} />
	{#if library.items.length === 0 && !shown}
		<p class="empty">{deviceMode.deviceKind ? `Search on the left and hover ${EMPTY_NOUNS[deviceMode.deviceKind]} to see it here. The + adds it.` : 'Drop a file here, or search for a target.'}</p>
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
