<script lang="ts">
	// A brand and its products. Found by a query, it lists what matched under a heading. Browsing
	// with nothing typed, it's one row that opens to list all its products. Products list best sound
	// percentile first, once every one is ranked. Hovering the brand
	// previews all its products as one average, and + adds that.
	import { percentileColor } from '../ui/percentileColor';
	import Icon from '../ui/Icon.svelte';
	import ProductRow from './ProductRow.svelte';
	import { MODE_WORDS } from './modeWords';
	import BrandSpread from './BrandSpread.svelte';
	import { BRAND_PERCENTILES, BRAND_SPREADS } from '../../lib/brandPercentiles';
	import { plural } from '../../lib/numberText';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { brandEntryId, type Sources } from '../../lib/sources.svelte';
	import type { DeviceKind } from '../../lib/types';
	import { MODE_OF_KIND, type BrandGroup } from './results';
	import { brandKey, type Preview } from './preview.svelte';

	let {
		group,
		browsing,
		deviceKind,
		database,
		library,
		sources,
		preview,
	}: { group: BrandGroup; browsing: boolean; deviceKind: DeviceKind; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	let open = $state(false);
	const listed = $derived(browsing ? (open ? database.brandProducts(group.brand, deviceKind) : []) : group.products);
	const products = $derived(sources.scores.ranked(listed));
	const entryId = $derived(brandEntryId(group.brand, deviceKind));
	const added = $derived(library.isAdded(entryId));
	const loading = $derived(sources.loading.includes(entryId));
	const addLabel = $derived(`Add the average of every ${group.brand} product`);
	// An opened brand stays on the graph until it's closed or leaves the list. A search shows
	// brands as headings that don't open, so none is open then.
	$effect(() => {
		if (browsing && open) return preview.pinBrand(group.brand, deviceKind);
	});
	const previewing = $derived(preview.shown?.target.key === brandKey(group.brand));
	const percentile = $derived(BRAND_PERCENTILES[deviceKind][group.brand]);
	const spread = $derived(BRAND_SPREADS[deviceKind][group.brand]);
	const percentileTitle = $derived(
		percentile === undefined
			? 'No sound percentile: none of its products could be ranked'
			: `Its median product sounds better than ${percentile}% of ${MODE_WORDS[MODE_OF_KIND[deviceKind]].products}. Half its products rank above that, half below.`,
	);
</script>

{#snippet spreadCell()}
	<span class="spread" title={spread ? 'How all its products spread over sound percentiles, worst at the left' : undefined}>
		{#if spread}<BrandSpread {spread} />{/if}
	</span>
{/snippet}

{#snippet addBrand()}
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} title={addLabel} onclick={() => { preview.dismiss(); sources.addBrand(group.brand, deviceKind); }}><Icon name="plus" size={14} /></button>
	{/if}
{/snippet}

{#if browsing}
	<div class="brand-row" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)}>
		<button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
			<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
			<span class="brand" class:open>{group.brand}</span>
		</button>
		{@render spreadCell()}
		<span class="numbers percentile" style:color={percentile === undefined ? undefined : percentileColor(percentile)} title={percentileTitle}>{percentile ?? '-'}</span>
		<span class="numbers count" title={plural(group.total, 'product')}>{group.total}</span>
		{@render addBrand()}
	</div>
{:else}
	<div class="heading" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)}>
		<h3>{group.brand}</h3>
		{@render spreadCell()}
		<span class="add-column">{@render addBrand()}</span>
	</div>
{/if}
{#if !products}
	<p class="ranking" class:indented={browsing}>Ranking {plural(listed.length, 'product')}...</p>
{:else if products.length > 0}
	<div role="list" class:indented={browsing}>
		{#each products as product (product.product)}
			<ProductRow {product} {database} {library} {sources} {preview} />
		{/each}
	</div>
{/if}

<style>
	/* Its columns match .brand-row's, so the spread lines up with the ones above and below. */
	.heading {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto var(--number-column) var(--number-column) 16px;
		align-items: end;
		column-gap: 8px;
		margin: 0 6px;
		padding: 18px 16px 6px 10px;
	}
	.add-column {
		grid-column: 5;
		display: flex;
	}
	h3 {
		margin: 0;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	/* Its numbers line up with ProductRow's. */
	.brand-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto var(--number-column) var(--number-column) 16px;
		align-items: center;
		column-gap: 8px;
		height: 34px;
		margin: 0 6px;
		padding: 0 16px 0 10px;
		border-radius: 4px;
		font-size: 14.5px;
	}
	.brand-row:hover {
		background: var(--surface-hover);
	}
	.toggle {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: left;
	}
	.add,
	.add-space {
		width: 16px;
		flex: none;
	}
	.add {
		color: var(--text-off);
	}
	.brand-row:hover .add:enabled,
	.heading:hover .add:enabled {
		color: var(--text-main);
	}
	/* + puts the accent curve on the graph, so it turns the accent under the pointer. */
	.add:enabled:hover {
		color: var(--accent);
	}
	.chevron {
		color: var(--text-quiet);
	}
	.brand {
		font-weight: 500;
	}
	.brand.open {
		font-weight: 600;
		color: var(--accent);
	}
	/* The brand whose products are on the graph, tinted like them. */
	.brand-row.previewing,
	.heading.previewing {
		background: var(--accent-soft);
	}
	.percentile {
		text-align: right;
	}
	.count {
		text-align: right;
		color: var(--text-quiet);
	}
	.ranking {
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 0 0 30px;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: var(--row-height);
	}
	.ranking.indented {
		padding-left: 50px;
	}
	.indented :global(.product) {
		padding-left: 20px;
	}
</style>
