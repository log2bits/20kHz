<script lang="ts">
	import Help from './Help.svelte';
	import ProductView from './ProductView.svelte';
	import { DISPLAY_GRID } from '../lib/curveMath';
	import { CATEGORY_LABELS, productName, type ProductCategory } from '../lib/database.svelte';
	import { isLine, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { Sources } from '../lib/sources.svelte';

	/** Database products whose response is closest to one curve on the graph, any curve. */
	let { library, sources, item }: { library: Library; sources: Sources; item: LibraryItem } = $props();

	const MATCH_COUNT = 10;
	const CATEGORIES = Object.keys(CATEGORY_LABELS) as ProductCategory[];
	const DATABASE_ID = /^db-(\d+)$/;

	function guessCategory(): ProductCategory {
		const kind = isLine(item) ? library.curveOf(item).meta.kind : item.upper.curve.meta.kind;
		return kind === 'iem' ? 'iem' : 'headphones';
	}

	let category = $state<ProductCategory>(guessCategory());
	let openProduct = $state<number | null>(null);
	const ownMeasurement = $derived.by(() => {
		const match = item.catalogId ? DATABASE_ID.exec(item.catalogId) : null;
		return match ? Number(match[1]) : undefined;
	});
	const drawn = $derived(library.drawn.get(item.id));
	const matches = $derived(drawn && !drawn.error ? sources.database.similarToCurve(DISPLAY_GRID, drawn.values, category, MATCH_COUNT, ownMeasurement) : []);
</script>

{#if openProduct !== null}
	<ProductView {library} {sources} product={openProduct} onback={() => (openProduct = null)} />
{:else}
	<div class="similar">
		<div class="categories" role="group" aria-label="Look among">
			{#each CATEGORIES as option (option)}
				<button class:active={category === option} aria-pressed={category === option} onclick={() => (category = option)}>{CATEGORY_LABELS[option]}</button>
			{/each}
			<Help title="Finding similar headphones">
				<p>Products are ranked by RMS difference from this curve, 20 Hz to 10 kHz, with each curve's DF off, so what rig measured them matters less.</p>
				<p>Add average adds every measurement faint, plus a curve that averages them.</p>
			</Help>
		</div>
		{#if sources.database.status !== 'ready'}
			<p class="note">The headphone database isn't loaded.</p>
		{:else if matches.length === 0}
			<p class="note">Nothing to compare yet.</p>
		{:else}
			<ul>
				{#each matches as match (match.product)}
					{@const averaging = sources.loading.includes(`average-${match.product}`)}
					<li>
						<button class="name" onclick={() => (openProduct = match.product)} title="See its measurements">
							<span class="product">{productName(match)}</span>
							<span class="muted">{match.measurements === 1 ? '1 measurement' : `${match.measurements} measurements`}</span>
						</button>
						<span class="distance" title="RMS difference from 20 Hz to 10 kHz">{match.distance_db.toFixed(1)} dB</span>
						<button
							class="add"
							aria-disabled={averaging}
							onclick={() => !averaging && sources.addProduct(match)}
							title={match.measurements > 1 ? 'Adds every measurement faint, and their average' : 'Adds its measurement'}
						>
							{averaging ? 'Adding...' : match.measurements > 1 ? 'Add average' : 'Add'}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}

<style>
	.similar {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.categories {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.categories button {
		font-size: var(--text-detail);
		padding: 2px 10px;
	}
	.categories button.active {
		border-color: var(--after);
		color: var(--text);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 3px 0;
		border-bottom: 1px solid var(--grid);
	}
	li:last-child {
		border-bottom: none;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		background: none;
		border: none;
		padding: 3px 4px;
		text-align: left;
		border-radius: var(--radius-small);
	}
	.name:hover {
		background: var(--selected);
	}
	.product {
		max-width: 100%;
		color: var(--text);
		font-size: var(--text-body);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.muted {
		font-size: var(--text-small);
		color: var(--muted);
	}
	.distance {
		flex: none;
		font-family: var(--font-mono);
		font-size: var(--text-detail);
		color: var(--text-secondary);
	}
	.add {
		flex: none;
		font-size: var(--text-detail);
		padding: 3px 8px;
		min-width: 7.5em;
	}
	.add[aria-disabled='true'] {
		opacity: 0.7;
		cursor: default;
	}
	.note {
		margin: 0;
		font-size: var(--text-detail);
		color: var(--muted);
	}
</style>
