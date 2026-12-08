<script lang="ts">
	// The EQ workspace's graph: the target, the measurement with the EQ on, and a handle per
	// filter to drag. Clicking a handle opens its settings beside it.
	import Graph, { type DragPhase } from '../graph/Graph.svelte';
	import EqLegend from './EqLegend.svelte';
	import ImageMenu from '../graph/ImageMenu.svelte';
	import FilterPopover from './FilterPopover.svelte';
	import { BASE_DOMAIN_DB, eqLines, fittedDomain, type ShownLines } from './eqLines';
	import { asHeard, heardView } from '../../lib/heardView.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Hearing } from '../graph/scene';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import type { Library } from '../../lib/library.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';

	/** The plot area's width over its height, the same as the DB's, so curves keep their slopes. */
	const PLOT_ASPECT_RATIO = 1740 / 927;
	const RANGE_EASE_MS = 300;

	let { library, studio, shown = $bindable() }: { library: Library; studio: Studio; shown: ShownLines } = $props();

	/** The ears are the EQ'd headphone's, as for what the EQ fits. */
	const hear = $derived.by((): Hearing => {
		const kind = library.earKind();
		return heardView.on && deviceMode.deviceKind && kind ? (values) => asHeard(values, kind) : (values) => values;
	});
	const lines = $derived(eqLines(library, studio, shown, hear));
	/** Held while a handle is dragged, so the scale doesn't move under the pointer. */
	let heldDomain = $state<[number, number] | null>(null);
	const domain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		domain.target = heldDomain ?? fittedDomain(lines);
	});

	let plot = $state<HTMLDivElement | null>(null);
	const title = $derived(library.measurement ? `${library.measurement.name} to ${library.target?.name ?? 'no target yet'}` : 'Nothing to EQ yet');

	function dragHandle(slot: number, phase: DragPhase, frequency: number, gain: number) {
		if (phase === 'start') heldDomain = domain.current;
		if (phase === 'end') heldDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}
</script>

{#snippet filterPopover(slot: number)}
	<FilterPopover {studio} filterSlot={slot} />
{/snippet}

<div class="eq-graph">
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={lines.series}
		thinLines={lines.thinLines}
		handles={lines.handles}
		selectedSlot={studio.selectedSlot}
		yDomain={domain.current}
		aspectRatio={PLOT_ASPECT_RATIO}
		regionNames="below"
		handlePopover={filterPopover}
		onHandleDrag={dragHandle}
		onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
		onSelect={(slot) => (studio.selectedSlot = slot)}
		onHandleDoubleClick={(slot) => studio.togglePin(slot)}
		bind:plotElement={plot}
	/>
	<ImageMenu {plot} filename={library.measurement ? `${library.measurement.name} EQ` : 'EQ Studio EQ'} />
	<EqLegend rows={lines.rows} bind:shown />
	{#if !library.measurement}
		<p class="empty">Pick what to make sound like what on the left.</p>
	{/if}
</div>

<style>
	.eq-graph {
		position: relative;
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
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
