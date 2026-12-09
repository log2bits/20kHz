<script lang="ts">
	// A brand and its products. Found by a query, it lists what matched under a heading. Browsing
	// with nothing typed, it's one row that opens to list all its products. Products list best sound
	// percentile first, once every one is ranked. Hovering the brand
	// previews all its products as one average, and + adds that.
	import Icon from '../ui/Icon.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import ProductRow from './ProductRow.svelte';
	import BrandPercentile from './BrandPercentile.svelte';
	import { plural } from '../../lib/numberText';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { brandEntryId, type Sources } from '../../lib/sources.svelte';
	import type { DeviceKind } from '../../lib/types';
	import type { BrandGroup } from './results';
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
</script>

{#snippet addBrand()}
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={() => { preview.dismiss(); sources.addBrand(group.brand, deviceKind); }}><Icon name="plus" size={14} /></button>
	{/if}
{/snippet}

{#if browsing}
	<div
		class="brand-row"
		class:previewing
		role="listitem"
		onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)}
		oncontextmenu={(event) =>
			contextMenu.open(event, [
				[{ label: 'Add the average of every product', disabled: loading || added, run: () => { preview.dismiss(); sources.addBrand(group.brand, deviceKind); } }],
				[{ label: open ? 'Close' : 'Show products', run: () => (open = !open) }],
			])}
	>
		<button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
			<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
			<span class="brand" class:open>{group.brand}</span>
		</button>
		<BrandPercentile brand={group.brand} kind={deviceKind} />
		<span class="numbers count">{group.total}</span>
		{@render addBrand()}
	</div>
{:else}
	<div class="heading" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)}>
		<h3 class="section-title">{group.brand}</h3>
		<BrandPercentile brand={group.brand} kind={deviceKind} />
		<span class="count-space"></span>
		{@render addBrand()}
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
	/* Its columns match .brand-row's, so the percentile lines up with the ones below. */
	.heading {
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--number-column) var(--number-column) 16px;
		align-items: end;
		column-gap: 8px;
		margin: 0 6px;
		padding: 18px 16px 6px 10px;
	}
	/* Its numbers line up with ProductRow's. */
	.brand-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--number-column) var(--number-column) 16px;
		align-items: center;
		column-gap: 8px;
		height: 34px;
		margin: 0 6px;
		padding: 0 16px 0 10px;
		border-radius: var(--radius-control);
		font-size: var(--size-heading);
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
