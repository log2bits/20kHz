<script lang="ts">
	// A brand and its products. Found by a query, it lists what matched under a heading. Browsing
	// with nothing typed, it's one row that opens to list all its products. Products list best sound
	// percentile first, once every one is ranked. It lists every kind it makes. Hovering the brand
	// previews its products as an average, and + adds that: vs preference of every kind it makes,
	// each against its own kind's middle, and in a DF view or raw of the one kind shown.
	import Icon from '../ui/Icon.svelte';
	import ProductRow from './ProductRow.svelte';
	import BrandStats from './BrandStats.svelte';
	import { StatsHover } from './statsHover.svelte';
	import { plural } from '../../lib/numberText';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { brandOrigin, originKey } from '../../lib/origin';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { followKind } from './followKind';
	import { brandProductsOfEveryKind, type BrandGroup } from './results';
	import { brandKey, type Preview } from './preview.svelte';

	let {
		group,
		browsing,
		database,
		library,
		sources,
		preview,
		active = true,
		open = $bindable(false),
	}: {
		group: BrandGroup;
		browsing: boolean;
		database: MeasurementDb;
		library: Library;
		sources: Sources;
		preview: Preview;
		/** False while the list it's in is hidden for another kind, so it stays open but off the graph. */
		active?: boolean;
		/** Whether its products show, kept by the list so it lasts while the row's off screen. */
		open?: boolean;
	} = $props();

	const listed = $derived(browsing ? (open ? brandProductsOfEveryKind(database, group.brand, group.kinds) : []) : group.products);
	/** Its average is of one kind: the one the graph shows when it shows only one this brand
	 *  makes, else the one it makes most of. */
	const deviceKind = $derived(
		graphScale.dfKind !== null && group.kinds.includes(graphScale.dfKind)
			? graphScale.dfKind
			: deviceMode.headphoneKind !== null && group.kinds.includes(deviceMode.headphoneKind)
				? deviceMode.headphoneKind
				: group.kinds[0],
	);
	/** Vs preference, every kind counts, and it ranks among every brand. */
	const acrossKinds = $derived(graphScale.current === 'preference');
	const every = $derived(acrossKinds ? group.kinds : null);
	const products = $derived(sources.scores.ranked(listed));
	const entryId = $derived(originKey(brandOrigin(group.brand, acrossKinds ? 'all' : deviceKind)));
	const added = $derived(library.isAdded(entryId));
	const loading = $derived(sources.loading.includes(entryId));
	const addLabel = $derived(`Add the average of every ${group.brand} product`);
	// An opened brand stays on the graph until it's closed or leaves the list. A search shows
	// brands as headings that don't open, so none is open then.
	$effect(() => {
		if (browsing && open && active) return preview.pinBrand(group.brand, deviceKind, every);
	});
	const stats = new StatsHover();
	let statsAnchor = $state<HTMLElement | null>(null);
	const previewing = $derived(preview.shown?.target.key === brandKey(group.brand));

	function hover(): void {
		if (!acrossKinds) followKind(deviceKind, sources);
		preview.hoverBrand(group.brand, deviceKind, every);
		stats.enter();
	}

	function add(): void {
		preview.dismiss();
		if (acrossKinds) return void sources.addBrandAcrossKinds(group.brand, group.kinds, deviceKind);
		followKind(deviceKind, sources);
		void sources.addBrand(group.brand, deviceKind);
	}
</script>

{#snippet addBrand()}
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={add}><Icon name="plus" size={14} /></button>
	{/if}
{/snippet}

<!-- Browsing, an open brand's products sit under it a gap apart. Found by a query, it's a
     section: the brand as its title, then what matched. -->
<svelte:element this={browsing ? 'div' : 'section'} class="stack">
	{#if browsing}
		<div
			bind:this={statsAnchor}
			class="list-row action brand-row"
			class:hovered={previewing}
			class:picked={open}
			role="listitem"
			onpointerenter={hover}
			onpointerleave={stats.leave}
			onfocusin={stats.enter}
			onfocusout={stats.leave}
		>
			<button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
				<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
				<span class="label" class:open>{group.brand}</span>
			</button>
			{@render addBrand()}
		</div>
	{:else}
		<div
			bind:this={statsAnchor}
			class="title-row heading"
			class:hovered={previewing}
			role="listitem"
			onpointerenter={hover}
			onpointerleave={stats.leave}
			onfocusin={stats.enter}
			onfocusout={stats.leave}
		>
			<h3 class="label">{group.brand}</h3>
			<span class="inline end">{@render addBrand()}</span>
		</div>
	{/if}
	{#if !products}
		<p class="list-row ranking" style:--depth={browsing ? 1 : 0}>Ranking {plural(listed.length, 'product')}...</p>
	{:else if products.length > 0}
		<div class="stack" role="list">
			{#each products as product (product.product)}
				<ProductRow {product} depth={browsing ? 1 : 0} {database} {library} {sources} {preview} />
			{/each}
		</div>
	{/if}
</svelte:element>
<BrandStats
	brand={group.brand}
	ranking={acrossKinds ? 'all' : deviceKind}
	total={group.total}
	loadTone={() => (acrossKinds ? sources.scores.brandToneAcrossKinds(group.brand, group.kinds) : sources.scores.brandTone(group.brand, deviceKind))}
	anchor={statsAnchor}
	hover={stats}
/>

<style>
	.brand-row {
		font-size: var(--size-heading);
	}
	/* The toggle fills the row's height, so all of it opens the brand. */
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
		font: inherit;
		text-align: left;
	}
	h3 {
		margin: 0;
		font: inherit;
	}
	/* A title's + sits where a row's does, an inset in from the end. */
	.heading {
		padding-right: var(--inset);
		border-radius: var(--radius-control);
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
		display: flex;
		color: var(--text-quiet);
	}
	.brand-row .label {
		font-weight: 500;
	}
	.brand-row .label.open {
		font-weight: 600;
	}
	/* The brand whose products are on the graph, as under the pointer. */
	.heading.hovered {
		background: var(--surface-hover);
	}
	.ranking {
		margin: 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
