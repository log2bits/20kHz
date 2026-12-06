<script lang="ts">
	// Database products whose response is closest to one curve on the graph, any curve.
	import Panel from '../../ui/Panel.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import ProductView from '../top/ProductView.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { CATEGORY_LABELS, productName, type ProductCategory } from '../../lib/database.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';

	let { library, sources, item, anchor, open = $bindable(false) }: { library: Library; sources: Sources; item: LibraryItem; anchor: HTMLElement | null; open?: boolean } = $props();

	const MATCH_COUNT = 10;
	const CATEGORY_CHOICES = (Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((category) => ({ value: category, label: CATEGORY_LABELS[category] }));
	const DATABASE_ID = /^db-(\d+)$/;

	function guessCategory(): ProductCategory {
		const kind = isLine(item) ? library.curveOf(item).meta.kind : item.upper.curve.meta.kind;
		return kind === 'iem' ? 'iem' : 'headphones';
	}

	let category = $state<ProductCategory>(deviceMode.category ?? guessCategory());
	let openProduct = $state<number | null>(null);
	const ownMeasurement = $derived.by(() => {
		const match = item.catalogId ? DATABASE_ID.exec(item.catalogId) : null;
		return match ? Number(match[1]) : undefined;
	});
	const drawn = $derived(library.drawn.get(item.id));
	const matches = $derived(drawn && !drawn.error ? sources.database.similarToCurve(DISPLAY_GRID, drawn.values, category, MATCH_COUNT, ownMeasurement) : []);
</script>

<Panel floating title="Sounds like {item.name}" name help="similar" bind:open {anchor} placeKey="similar" width={400}>
	{#if openProduct !== null}
		<ProductView {library} {sources} product={openProduct} onback={() => (openProduct = null)} />
	{:else}
		<Segmented label="Look among" stretch choices={CATEGORY_CHOICES} value={category} onchange={(next) => (category = next)} />
		{#if sources.database.status !== 'ready'}
			<p class="panel-note">The headphone database isn't loaded.</p>
		{:else if matches.length === 0}
			<p class="panel-note">Nothing to compare yet.</p>
		{:else}
			<ul class="row-list scroll-list matches">
				{#each matches as match (match.product)}
					{@const averaging = sources.loading.includes(`average-${match.product}`)}
					<li>
						<button class="row-hit" onclick={() => (openProduct = match.product)} aria-label="See every measurement of {productName(match)}"></button>
						<span class="row-name" title={productName(match)}>{productName(match)}</span>
						<span class="count" title="{match.measurements} measurements">{match.measurements}</span>
						<span class="distance" title="RMS difference from 20 Hz to 10 kHz">{match.distance_db.toFixed(1)} dB</span>
						<button
							class="add"
							disabled={averaging}
							onclick={() => sources.addProduct(match)}
							title={match.measurements > 1 ? 'Adds every measurement faint, and their average' : 'Adds its measurement'}
						>
							{averaging ? 'Adding' : match.measurements > 1 ? 'Average' : 'Add'}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</Panel>

<style>
	.matches {
		--row-columns: minmax(0, 1fr) auto auto auto;
		max-height: 360px;
	}
	.count {
		color: var(--faint);
		font-size: var(--text-small);
	}
	.distance {
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	/* A pill-height button, so it sits evenly in the row's corner. */
	.add {
		height: var(--pill-height);
		padding: 0 7px;
		border-radius: 999px;
		corner-shape: round;
		font-size: 9.5px;
	}
</style>
