<script lang="ts">
	// A product in the results. Hovering previews all its measurements and their average, + adds
	// the average, and opening it lists the measurements to pick from.
	import { percentileColor } from '../ui/percentileColor';
	import Icon from '../ui/Icon.svelte';
	import MeasurementRow from './MeasurementRow.svelte';
	import { MODE_WORDS } from './modeWords';
	import { plural } from '../../lib/numberText';
	import { productName, withDf, type MeasurementDb, type ProductSummary } from '../../lib/database.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { productKey, type Preview } from './preview.svelte';
	import { untrack } from 'svelte';

	let { product, database, library, sources, preview }: { product: ProductSummary; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	let open = $state(false);
	let showVariations = $state(false);
	const detail = $derived(database.product(product.product));
	// With one of its measurements picked out, that row is tinted instead.
	const previewing = $derived(preview.shown?.target.key === productKey(product.product) && preview.highlighted === null);
	const usable = $derived(detail ? withDf(detail.measurement_list).length : 0);
	const loading = $derived(sources.loading.includes(`average-${product.product}`));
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
	const percentileTitle = $derived(
		percentile === null
			? 'No sound percentile: none of its measurements has a DF'
			: `Sounds better than ${percentile}% of ${MODE_WORDS[product.category].products}. Its average sits closer to the middle of the preference bounds, as most people hear it.`,
	);
	const measurementsTitle = $derived(plural(product.measurements, 'measurement'));
	const variationsLabel = $derived(`${showVariations ? 'Hide' : 'Show'} ${variationCount} ${variationCount === 1 ? 'variation' : 'variations'}`);
</script>

<div bind:this={row} class="product" class:previewing role="listitem" onpointerenter={() => detail && preview.hoverProduct(detail)}>
	<button class="name" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
		<span class="model" class:open>{shownName}</span>
	</button>
	<span class="numbers percentile" style:color={percentile == null ? undefined : percentileColor(percentile)} title={percentile === undefined ? undefined : percentileTitle}>{percentile === undefined ? '' : (percentile ?? '-')}</span>
	<span class="numbers count" title={measurementsTitle}>{product.measurements}</span>
	<button class="bare-icon add" disabled={loading || usable === 0} aria-label={addLabel} title={addLabel} onclick={() => { preview.dismiss(); sources.addProduct(product); }}><Icon name="plus" size={14} /></button>
</div>
{#if open && detail}
	<div role="list">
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
		grid-template-columns: minmax(0, 1fr) var(--number-column) var(--number-column) 16px;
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
		background: var(--accent-soft);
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
	.percentile {
		text-align: right;
	}
	.count {
		text-align: right;
		color: var(--text-quiet);
	}
	.add {
		color: var(--text-off);
	}
	.variations-toggle {
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 0 0 58px;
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
