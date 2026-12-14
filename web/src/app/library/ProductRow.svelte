<script lang="ts">
	// A product in the results. Hovering previews all its measurements and their average, + adds
	// the average, and opening it lists the measurements to pick from.
	import Icon from '../ui/Icon.svelte';
	import MeasurementRow from './MeasurementRow.svelte';
	import { productName, withDf, type MeasurementDb, type ProductSummary } from '../../lib/database.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { originKey, productOrigin } from '../../lib/origin';
	import { useGear } from '../../lib/gearControl.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { productKey, type Preview } from './preview.svelte';
	import { untrack } from 'svelte';
	import ProductStats from './ProductStats.svelte';
	import { StatsHover } from './statsHover.svelte';
	import { followKind } from './followKind';
	import { KIND_OF_CATEGORY, MODE_OF_KIND } from './results';
	import { MODE_WORDS } from './modeWords';

	let {
		product,
		depth = 0,
		database,
		library,
		sources,
		preview,
	}: {
		product: ProductSummary;
		/** How far in its text sits: under an open brand, one level. Its measurements go one more. */
		depth?: number;
		database: MeasurementDb;
		library: Library;
		sources: Sources;
		preview: Preview;
	} = $props();

	let open = $state(false);
	const kind = $derived(KIND_OF_CATEGORY[product.category]);
	function add() {
		preview.dismiss();
		followKind(kind, sources);
		void sources.addProduct(product);
	}
	let showVariations = $state(false);
	const detail = $derived(database.product(product.product));
	// With one of its measurements picked out, that row is tinted instead.
	const previewing = $derived(preview.shown?.target.key === productKey(product.product) && preview.highlighted === null);
	const usable = $derived(detail ? withDf(detail.measurement_list).length : 0);
	const loading = $derived(sources.loading.includes(originKey(productOrigin(product.product))));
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

<div class="stack">
	<div
		bind:this={row}
		class="list-row action product"
		class:hovered={previewing}
		class:picked={open}
		style:--depth={depth}
		role="listitem"
		onpointerenter={() => {
			followKind(kind, sources);
			if (detail) preview.hoverProduct(detail);
			stats.enter();
		}}
		onpointerleave={stats.leave}
		onfocusin={stats.enter}
		onfocusout={stats.leave}
	>
		<button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
			<span class="icon chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
			<span class="icon" title={MODE_WORDS[MODE_OF_KIND[kind]].one}><Icon name={MODE_WORDS[MODE_OF_KIND[kind]].icon} device size={13} /></span>
			<span class="label" class:open>{shownName}</span>
		</button>
		<button class="bare-icon add" disabled={loading || usable === 0} aria-label={addLabel} onclick={add}><Icon name="plus" size={14} /></button>
	</div>
	{#if open && detail}
		<div class="stack" role="list">
			<p class="caption-row" style:--depth={depth + 1}>Measured by</p>
			{#each detail.measurement_list as info (info.measurement)}
				<MeasurementRow product={detail} {info} depth={depth + 1} {library} {sources} {preview} />
			{/each}
			{#if variations.length > 0}
				<button class="list-row variations-toggle" style:--depth={depth + 1} aria-expanded={showVariations} onclick={() => (showVariations = !showVariations)}>{variationsLabel}</button>
			{/if}
			{#if showVariations}
				{#each variations as variation (variation.product)}
					{#each variation.measurement_list as info (info.measurement)}
						<MeasurementRow product={variation} {info} depth={depth + 1} {library} {sources} {preview} variant={variation.variant} />
					{/each}
				{/each}
			{/if}
		</div>
	{/if}
</div>
{#if detail}<ProductStats name={shownName} measurements={product.measurements} variations={variationCount} {percentile} loadTone={() => sources.scores.productTone(detail)} anchor={row} hover={stats} />{/if}

<style>
	/* The toggle fills the row's height, so all of it opens the product. */
	.toggle {
		flex: 1;
		min-width: 0;
		align-self: stretch;
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
		margin: calc(-1 * var(--gap)) 0;
		padding: 0;
		border: 0;
		background: none;
		text-align: left;
	}
	.icon {
		display: flex;
		flex: none;
		color: var(--text-quiet);
	}
	.label.open {
		font-weight: 600;
	}
	.caption-row {
		margin: 0;
	}
	.variations-toggle {
		color: var(--text-quiet);
	}
	.variations-toggle:hover {
		color: var(--text-main);
	}
	.add {
		width: 16px;
		flex: none;
		color: var(--text-off);
	}
	.product:hover .add:enabled {
		color: var(--text-main);
	}
	/* + puts the accent curve on the graph, so it turns the accent under the pointer. */
	.add:enabled:hover {
		color: var(--accent);
	}
</style>
