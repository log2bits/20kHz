<script lang="ts">
	// Every brand of the kinds shown, then the groups of human ears, for browsing with nothing typed.
	// There are well over a thousand brands, so only the rows near what the list shows are built,
	// each placed where it'd sit among the rest. A row's height is measured once it's drawn, and a
	// row not drawn yet counts as a closed brand. An open brand stays built wherever it scrolls,
	// so its products stay open and its lines stay on the graph.
	import { onMount } from 'svelte';
	import BrandGroupView from './BrandGroup.svelte';
	import EarGroup from './EarGroup.svelte';
	import { earGroupsFor } from '../../lib/ears';
	import { allBrands } from './results';
	import { CONTROL, GAP } from '../ui/geometry';
	import type { HeadphoneKind } from '../../lib/types';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Preview } from './preview.svelte';

	let {
		active,
		kinds,
		database,
		library,
		sources,
		preview,
	}: { active: boolean; kinds: readonly HeadphoneKind[]; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	/** Rows built past each end of what shows, so a quick scroll doesn't show blanks. */
	const OVERSCAN_PX = 600;

	const brands = $derived(allBrands(database, kinds));
	/** Measured heights by brand. */
	let heights = $state<Record<string, number>>({});
	/** Brands opened, kept built while they're off screen. */
	let opened = $state<Record<string, boolean>>({});
	const heightOf = (brand: string) => heights[brand] ?? CONTROL;
	/** Where each row starts, and the whole list's height. */
	const layout = $derived.by(() => {
		const tops = new Array<number>(brands.length);
		let top = 0;
		for (let index = 0; index < brands.length; index++) {
			tops[index] = top;
			top += heightOf(brands[index].brand) + GAP;
		}
		return { tops, total: Math.max(0, top - GAP) };
	});

	let host = $state<HTMLDivElement | null>(null);
	/** The part of the list in view, from its top. */
	let view = $state({ top: 0, height: 0 });
	const shown = $derived.by(() => {
		const from = view.top - OVERSCAN_PX;
		const to = view.top + view.height + OVERSCAN_PX;
		const indices: number[] = [];
		for (let index = 0; index < brands.length; index++) {
			const top = layout.tops[index];
			const inView = top + heightOf(brands[index].brand) >= from && top <= to;
			if (inView || opened[brands[index].brand]) indices.push(index);
		}
		return indices;
	});

	onMount(() => {
		const scroller = host?.closest<HTMLElement>('.results');
		if (!host || !scroller) return;
		let frame = 0;
		const measure = () => {
			frame = 0;
			if (!host) return;
			view = { top: scroller.getBoundingClientRect().top - host.getBoundingClientRect().top, height: scroller.clientHeight };
		};
		const queue = () => (frame ||= requestAnimationFrame(measure));
		measure();
		scroller.addEventListener('scroll', queue, { passive: true });
		const resized = new ResizeObserver(queue);
		resized.observe(scroller);
		return () => {
			cancelAnimationFrame(frame);
			scroller.removeEventListener('scroll', queue);
			resized.disconnect();
		};
	});
	// Shown again, or with other kinds, the view is measured afresh.
	$effect(() => {
		void active;
		void brands;
		requestAnimationFrame(() => host?.closest('.results')?.dispatchEvent(new Event('scroll')));
	});

	/** Keeps a drawn row's height. */
	const sizes = new ResizeObserver((entries) => {
		for (const entry of entries) {
			const brand = (entry.target as HTMLElement).dataset.brand!;
			const height = (entry.target as HTMLElement).offsetHeight;
			if (height > 0 && heights[brand] !== height) heights[brand] = height;
		}
	});
	function measured(node: HTMLElement) {
		sizes.observe(node);
		return { destroy: () => sizes.unobserve(node) };
	}
</script>

<div bind:this={host} class="virtual" style:height="{layout.total}px">
	{#each shown as index (brands[index].brand)}
		{@const group = brands[index]}
		<div class="row" data-brand={group.brand} style:transform="translateY({layout.tops[index]}px)" use:measured>
			<BrandGroupView {group} browsing {active} {database} {library} {sources} {preview} bind:open={() => opened[group.brand] ?? false, (open) => (opened[group.brand] = open)} />
		</div>
	{/each}
</div>
{#each kinds as kind (kind)}
	{#each earGroupsFor(kind) as group (group.id)}
		<EarGroup {library} {sources} {preview} {group} {active} />
	{/each}
{/each}

<style>
	.virtual {
		position: relative;
		flex: none;
	}
	.row {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
	}
</style>
