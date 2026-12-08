<script lang="ts">
	// A target, bounds, DF curve or ear response in the results. + adds it. An ear's row picks its
	// line out of the group's preview while the pointer is on it.
	import DfMark from '../ui/DfMark.svelte';
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import type { CatalogEntry } from '../../lib/catalog';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let {
		entry,
		library,
		sources,
		highlighted = false,
		onhover,
	}: { entry: CatalogEntry; library: Library; sources: Sources; highlighted?: boolean; onhover?: () => void } = $props();
	const added = $derived(library.items.find((item) => item.catalogId === entry.id));
	const loading = $derived(sources.loading.includes(entry.id));
</script>

<div class="row" class:highlighted role="listitem" onpointerenter={onhover}>
	<span class="lead">{#if added}<Swatch color={library.colorOf(added)} dashed={entry.kind === 'target'} />{:else if highlighted}<Swatch color="var(--preview)" thick />{/if}</span>
	<span class="name" title={entry.source ? `${entry.name}, from ${entry.source}` : entry.name}>{entry.name}</span>
	{#if entry.dfStatus}<DfMark status={entry.dfStatus} />{:else}<span></span>{/if}
	{#if added}
		<span></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label="Add {entry.name}" title="Add {entry.name}" onclick={() => sources.addEntry(entry)}><Icon name="plus" size={14} /></button>
	{/if}
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: 18px minmax(0, 1fr) 16px 16px;
		align-items: center;
		column-gap: 10px;
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 16px 0 10px;
		border-radius: var(--radius-control);
	}
	.row:hover {
		background: var(--surface-hover);
	}
	.row.highlighted {
		background: var(--accent-soft);
	}
	.lead {
		display: flex;
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.add {
		color: var(--text-off);
	}
	.row:hover .add {
		color: var(--text-main);
	}
	/* + puts the curve on the graph, so it turns the accent under the pointer. */
	.add:hover {
		color: var(--accent);
	}
</style>
