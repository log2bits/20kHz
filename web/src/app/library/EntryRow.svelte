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
		depth = 0,
		onhover,
	}: { entry: CatalogEntry; library: Library; sources: Sources; highlighted?: boolean; depth?: number; onhover?: () => void } = $props();
	const added = $derived(library.items.find((item) => item.catalogId === entry.id));
	const loading = $derived(sources.loading.includes(entry.id));
</script>

<div class="list-row action entry" class:picked={highlighted} style:--depth={depth} role="listitem" onpointerenter={onhover}>
	<span class="lead">{#if added}<Swatch color={library.colorOf(added)} dashed={entry.kind === 'target'} />{:else if highlighted}<Swatch color="var(--preview)" thick />{/if}</span>
	<span class="label" title={entry.source ? `${entry.name}, from ${entry.source}` : entry.name}>{entry.name}</span>
	{#if entry.dfStatus}<DfMark status={entry.dfStatus} />{/if}
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label="Add {entry.name}" onclick={() => sources.addEntry(entry)}><Icon name="plus" size={14} /></button>
	{/if}
</div>

<style>
	.lead {
		width: 16px;
		display: flex;
		flex: none;
	}
	.label {
		flex: 1;
	}
	.add,
	.add-space {
		width: 16px;
		flex: none;
	}
	.add {
		color: var(--text-off);
	}
	.entry:hover .add {
		color: var(--text-main);
	}
	/* + puts the curve on the graph, so it turns the accent under the pointer. */
	.add:hover {
		color: var(--accent);
	}
</style>
