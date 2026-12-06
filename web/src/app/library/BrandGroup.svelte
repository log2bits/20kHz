<script lang="ts">
	// A brand and its products. Found by a query, it lists what matched under a heading. Browsing
	// with nothing typed, it's one row that opens to list all its products.
	import Icon from '../ui/Icon.svelte';
	import ProductRow from './ProductRow.svelte';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind } from '../../lib/types';
	import type { BrandGroup } from './results';
	import type { Preview } from './preview.svelte';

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
	const products = $derived(browsing ? (open ? database.brandProducts(group.brand, deviceKind) : []) : group.products);
</script>

{#if browsing}
	<button class="brand-row" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
		<span class="brand" class:open>{group.brand}</span>
		<span class="numbers count">{group.total}</span>
	</button>
{:else}
	<h3>{group.brand}</h3>
{/if}
{#if products.length > 0}
	<div role="list" class:indented={browsing}>
		{#each products as product (product.product)}
			<ProductRow {product} {database} {library} {sources} {preview} />
		{/each}
	</div>
{/if}

<style>
	h3 {
		margin: 0;
		padding: 18px 16px 6px;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.brand-row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: calc(100% - 12px);
		height: 34px;
		margin: 0 6px;
		padding: 0 16px 0 10px;
		border: 0;
		border-radius: 4px;
		background: none;
		font-size: 14.5px;
		text-align: left;
	}
	.brand-row:hover {
		background: var(--surface-hover);
	}
	.chevron {
		color: var(--text-quiet);
	}
	.brand {
		font-weight: 500;
	}
	.brand.open {
		font-weight: 600;
	}
	.count {
		margin-left: auto;
		color: var(--text-quiet);
	}
	.indented :global(.product) {
		padding-left: 20px;
	}
</style>
