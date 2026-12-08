<script lang="ts">
	// The database products whose sound is closest to one curve on the graph, among the mode's
	// kind of headphone. Raw has no kind, so it goes by the curve's own.
	import Popover from '../ui/Popover.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { productName, type ProductCategory } from '../../lib/database.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { library, sources, item, anchor, open = $bindable(false) }: { library: Library; sources: Sources; item: LibraryItem; anchor: HTMLElement | null; open?: boolean } = $props();

	const MATCH_COUNT = 12;
	const WIDTH = 380;
	/** A database measurement's own catalog id, so it doesn't match itself. */
	const DATABASE_ID = /^db-(\d+)$/;

	const category = $derived<ProductCategory>(deviceMode.category ?? (library.kindOf(item) === 'iem' ? 'iem' : 'headphones'));
	const ownMeasurement = $derived.by(() => {
		const match = item.catalogId ? DATABASE_ID.exec(item.catalogId) : null;
		return match ? Number(match[1]) : undefined;
	});
	const drawn = $derived(library.drawn.get(item.id));
	const matches = $derived(open && drawn && !drawn.error ? sources.database.similarToCurve(DISPLAY_GRID, drawn.values, category, MATCH_COUNT, ownMeasurement) : []);
</script>

<Popover bind:open {anchor} label="Sounds like {item.name}" width={WIDTH}>
	<div class="title">Sounds like {item.name}</div>
	{#if sources.database.status !== 'ready'}
		<p class="note">The database isn't loaded yet.</p>
	{:else if matches.length === 0}
		<p class="note">Nothing to compare yet.</p>
	{:else}
		<div class="table">
			<span class="heading">Product</span><span class="heading end" title="Measurements">Count</span><span class="heading end" title="RMS difference from 20 Hz to 10 kHz">Off by</span><span></span>
			{#each matches as match (match.product)}
				{@const adding = sources.loading.includes(`average-${match.product}`)}
				<span class="name" title={productName(match)}>{productName(match)}</span>
				<span class="numbers end quiet">{match.measurements}</span>
				<span class="numbers end">{match.distance_db.toFixed(1)} dB</span>
				<button class="text-button" disabled={adding} title={match.measurements > 1 ? 'Add its average, with each measurement faint' : 'Add its measurement'} onclick={() => sources.addProduct(match)}>{adding ? 'Adding' : 'Add'}</button>
			{/each}
		</div>
	{/if}
</Popover>

<style>
	.note {
		margin: 0;
		color: var(--text-quiet);
	}
	.table {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto auto;
		align-items: center;
		gap: 2px 12px;
		max-height: min(60vh, 420px);
		overflow-y: auto;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.end {
		text-align: right;
	}
	.quiet {
		color: var(--text-quiet);
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.text-button {
		color: var(--accent);
	}
</style>
