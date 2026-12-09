<script lang="ts">
	// A brand and its products. Browsing with nothing typed, it's one row, and opening it drills
	// in: the list shows only this brand, under a header with a way back. Found by a query, it
	// lists what matched under a heading. Products list best sound percentile first, once every
	// one is ranked. Hovering the brand previews all its products as one average, and + adds that.
	import Icon from '../ui/Icon.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import ProductRow from './ProductRow.svelte';
	import BrandPercentile from './BrandPercentile.svelte';
	import { MODE_WORDS } from './modeWords';
	import { MODE_OF_KIND } from './results';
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
		drilled = false,
		onopen,
		onback,
		deviceKind,
		database,
		library,
		sources,
		preview,
	}: {
		group: BrandGroup;
		browsing: boolean;
		/** Browsing, this brand is the only one listed, with its products. */
		drilled?: boolean;
		onopen?: () => void;
		onback?: () => void;
		deviceKind: DeviceKind;
		database: MeasurementDb;
		library: Library;
		sources: Sources;
		preview: Preview;
	} = $props();

	const listed = $derived(browsing ? (drilled ? database.brandProducts(group.brand, deviceKind) : []) : group.products);
	const products = $derived(sources.scores.ranked(listed));
	const entryId = $derived(brandEntryId(group.brand, deviceKind));
	const added = $derived(library.isAdded(entryId));
	const loading = $derived(sources.loading.includes(entryId));
	const addLabel = $derived(`Add the average of every ${group.brand} product`);
	const allProducts = $derived(MODE_WORDS[MODE_OF_KIND[deviceKind]].products);
	// A drilled-in brand stays on the graph until it's left.
	$effect(() => {
		if (browsing && drilled) return preview.pinBrand(group.brand, deviceKind);
	});
	const previewing = $derived(preview.shown?.target.key === brandKey(group.brand));

	function addBrand() {
		preview.dismiss();
		sources.addBrand(group.brand, deviceKind);
	}

	function openMenu(event: MouseEvent) {
		contextMenu.open(event, [
			[{ label: 'Add the average of every product', disabled: loading || added, run: addBrand }],
			[drilled ? { label: `Back to all ${allProducts}`, run: () => onback?.() } : { label: 'Show products', run: () => onopen?.() }],
		]);
	}
</script>

{#snippet addButton()}
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={addBrand}><Icon name="plus" size={14} /></button>
	{/if}
{/snippet}

{#if browsing && drilled}
	<div class="drilled-head">
		<button class="back" onclick={() => onback?.()}><Icon name="chevronLeft" size={12} />All {allProducts}</button>
		<div class="brand-row open" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)} oncontextmenu={openMenu}>
			<h3 class="brand-title">{group.brand}</h3>
			<span class="stat count">{plural(group.total, 'product')}</span>
			<span class="stat"><BrandPercentile brand={group.brand} kind={deviceKind} /></span>
			{@render addButton()}
		</div>
	</div>
{:else if browsing}
	<div class="brand-row" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)} oncontextmenu={openMenu}>
		<button class="toggle" onclick={() => onopen?.()}>
			<span class="chevron"><Icon name="chevronRight" size={12} /></span>
			<span class="brand">{group.brand}</span>
		</button>
		<span class="stat count">{plural(group.total, 'product')}</span>
		<span class="stat"><BrandPercentile brand={group.brand} kind={deviceKind} /></span>
		{@render addButton()}
	</div>
{:else}
	<div class="brand-row heading" class:previewing role="listitem" onpointerenter={() => preview.hoverBrand(group.brand, deviceKind)}>
		<h3 class="section-title">{group.brand}</h3>
		<span></span>
		<span class="stat"><BrandPercentile brand={group.brand} kind={deviceKind} /></span>
		{@render addButton()}
	</div>
{/if}
{#if browsing && !drilled}
	<!-- Closed, a brand lists nothing under it. -->
{:else if !products}
	<p class="ranking">Ranking {plural(listed.length, 'product')}...</p>
{:else if products.length > 0}
	<div role="list">
		{#each products as product (product.product)}
			<ProductRow {product} {database} {library} {sources} {preview} />
		{/each}
	</div>
{/if}

<style>
	/* Its columns match ProductRow's, so the percentiles line up. */
	.brand-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto 16px;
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
	.heading {
		height: auto;
		align-items: end;
		padding-top: 18px;
		padding-bottom: 6px;
		font-size: var(--size-body);
	}
	.heading:hover {
		background: none;
	}
	/* Numbers only where you're looking: the row under the pointer, or the open brand. */
	.brand-row:not(:hover, :focus-within, .open, .previewing) .stat {
		display: none;
	}
	.stat:not(.count) {
		min-width: var(--number-column);
		text-align: right;
	}
	.count {
		color: var(--text-quiet);
		font-size: var(--size-small);
		white-space: nowrap;
	}
	.drilled-head {
		position: sticky;
		top: 0;
		z-index: 1;
		padding-bottom: 4px;
		background: var(--surface-1);
	}
	.back {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		margin: 0 6px;
		padding: 0 10px;
		border: 0;
		background: none;
		color: var(--text-quiet);
	}
	.back:hover {
		color: var(--text-main);
	}
	.brand-title {
		margin: 0;
		font-size: var(--size-heading);
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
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
	.brand {
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chevron {
		display: flex;
		color: var(--text-quiet);
	}
	.add,
	.add-space {
		/* The last column, even with the numbers left out. */
		grid-column: 4;
		width: 16px;
	}
	.add {
		color: var(--text-off);
	}
	.brand-row:hover .add:enabled {
		color: var(--text-main);
	}
	/* + puts the accent curve on the graph, so it turns the accent under the pointer. */
	.add:enabled:hover {
		color: var(--accent);
	}
	/* The brand whose products are on the graph, tinted like them. */
	.brand-row.previewing:not(.heading, .open) {
		background: var(--accent-soft);
	}
	.ranking {
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 0 0 30px;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: var(--row-height);
	}
</style>
