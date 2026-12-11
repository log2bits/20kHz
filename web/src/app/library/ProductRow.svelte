<script lang="ts">
	// A product in the results. Hovering previews all its measurements and their average, + adds
	// the average, and opening it lists the measurements to pick from.
	import Icon from '../ui/Icon.svelte';
	import MeasurementRow from './MeasurementRow.svelte';
	import { productName, withDf, type MeasurementDb, type ProductSummary } from '../../lib/database.svelte';
	import { productEntryId, type Sources } from '../../lib/sources.svelte';
	import { useGear } from '../../lib/gearControl.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { productKey, type Preview } from './preview.svelte';
	import { untrack } from 'svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import ProductStats from './ProductStats.svelte';
	import { StatsHover } from './statsHover.svelte';

	let { product, database, library, sources, preview }: { product: ProductSummary; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	let open = $state(false);
	let showVariations = $state(false);
	const detail = $derived(database.product(product.product));
	// With one of its measurements picked out, that row is tinted instead.
	const previewing = $derived(preview.shown?.target.key === productKey(product.product) && preview.highlighted === null);
	const usable = $derived(detail ? withDf(detail.measurement_list).length : 0);
	const loading = $derived(sources.loading.includes(productEntryId(product.product)));
	const gear = useGear();
	const owned = $derived(gear.gear.items.some((item) => item.curve.kind === 'product' && item.curve.product === product.product));
	const addLabel = $derived(
		usable > 1 ? `Add the average of ${usable} measurements` : usable === 1 ? `Add ${productName(product)}` : 'No measurement of this has a DF. Open it to add one and pick its DF',
	);
	const shownName = $derived(product.variant ? `${product.model} (${product.variant})` : product.model);
	const variations = $derived(detail?.variations ?? []);
	const variationCount = $derived(variations.reduce((total, variation) => total + variation.measurement_list.length, 0));
	let row = $state<HTMLDivElement | null>(null);
	// Clicking this product's line on the graph opens it here.
	$effect(() => {
		if (preview.openRequest !== product.product) return;
		untrack(() => {
			open = true;
			preview.openRequest = null;
			row?.scrollIntoView({ block: 'nearest' });
		});
	});
	// An opened product stays on the graph until it's closed or leaves the list.
	$effect(() => {
		if (open && detail) return preview.pinProduct(detail);
	});
	const percentile = $derived(detail ? sources.scores.ofProduct(detail) : undefined);
	const stats = new StatsHover();
	const variationsLabel = $derived(`${showVariations ? 'Hide' : 'Show'} ${variationCount} ${variationCount === 1 ? 'variation' : 'variations'}`);
</script>

<div
	bind:this={row}
	class="product"
	class:previewing
	role="listitem"
	onpointerenter={() => {
		if (detail) preview.hoverProduct(detail);
		stats.enter();
	}}
	onpointerleave={stats.leave}
	onfocusin={stats.enter}
	onfocusout={stats.leave}
	oncontextmenu={(event) =>
		contextMenu.open(event, [
			[{ label: usable > 1 ? 'Add the average' : 'Add', disabled: loading || usable === 0, run: () => { preview.dismiss(); sources.addProduct(product); } }],
			[{ label: owned ? 'In my gear' : 'Add to my gear', disabled: owned || usable === 0, run: () => { preview.dismiss(); void gear.addProduct(product); } }],
			[{ label: open ? 'Close' : 'Show measurements', run: () => (open = !open) }],
		])}
>
	<button class="name" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
		<span class="model" class:open>{shownName}</span>
	</button>
	<button class="bare-icon add" disabled={loading || usable === 0} aria-label={addLabel} onclick={() => { preview.dismiss(); sources.addProduct(product); }}><Icon name="plus" size={14} /></button>
</div>
{#if detail}<ProductStats name={shownName} measurements={product.measurements} variations={variationCount} {percentile} loadTone={() => sources.scores.productTone(detail)} anchor={row} hover={stats} />{/if}
{#if open && detail}
	<div class="measurements" role="list">
		<p class="measured-by">Measured by</p>
		{#each detail.measurement_list as info (info.measurement)}
			<MeasurementRow product={detail} {info} {library} {sources} {preview} />
		{/each}
		{#if variations.length > 0}
			<button class="variations-toggle" aria-expanded={showVariations} onclick={() => (showVariations = !showVariations)}>{variationsLabel}</button>
		{/if}
		{#if showVariations}
			{#each variations as variation (variation.product)}
				{#each variation.measurement_list as info (info.measurement)}
					<MeasurementRow product={variation} {info} {library} {sources} {preview} variant={variation.variant} />
				{/each}
			{/each}
		{/if}
	</div>
{/if}

<style>
	.product {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 16px;
		align-items: center;
		column-gap: 8px;
		height: 32px;
		margin: 0 6px;
		padding-right: 16px;
		border-radius: var(--radius-control);
	}
	.product:hover {
		background: var(--surface-picked);
	}
	/* The row whose curves are on the graph, tinted like them. */
	.product.previewing {
		background: var(--surface-hover);
	}
	.name {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		height: 100%;
		padding: 0 0 0 10px;
		border: 0;
		background: none;
		text-align: left;
	}
	.chevron {
		color: var(--text-quiet);
	}
	.model {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.model.open {
		font-weight: 600;
		color: var(--accent);
	}
	/* A line down the open product's measurements, so they read as part of it. */
	.measurements {
		margin: 0 0 6px 21px;
		border-left: 1px solid var(--line-soft);
	}
	.measured-by {
		margin: 4px 0 0;
		/* Lined up with the measurers' names in MeasurementRow. */
		padding: 0 0 0 38px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.add {
		color: var(--text-off);
	}
	.variations-toggle {
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 0 0 32px;
		border: 0;
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-body);
		text-align: left;
	}
	.variations-toggle:hover {
		color: var(--text-main);
	}
	.product:hover .add:enabled {
		color: var(--text-main);
	}
	/* + puts the accent curve on the graph, so it turns the accent under the pointer. */
	.add:enabled:hover {
		color: var(--accent);
	}
</style>
