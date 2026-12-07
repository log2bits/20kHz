<script lang="ts">
	// Every human ear response for the kind of headphone shown, as one group listed like a brand.
	// Hovering it draws all of them and their average, opening it lists each ear, and + adds the
	// median ear.
	import Icon from '../ui/Icon.svelte';
	import EntryRow from './EntryRow.svelte';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import { EAR_GROUPS } from '../../lib/ears';
	import type { DeviceKind } from '../../lib/types';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { earsKey, type Preview } from './preview.svelte';

	let { library, sources, preview, kind }: { library: Library; sources: Sources; preview: Preview; kind: DeviceKind } = $props();

	const group = $derived(EAR_GROUPS[kind]);

	let open = $state(false);
	const ears = $derived(sources.earEntries);
	/** --row-height in theme.css, which EntryRow uses. */
	const EAR_ROW_PX = 30;
	const NOTHING_BUILT: typeof ears = [];
	const builtEars = builtInSteps(() => (open ? ears : NOTHING_BUILT), EAR_ROW_PX);
	const median = $derived(sources.catalog.find((entry) => entry.id === group.medianId));
	const added = $derived(!median || library.isAdded(median.id));
	const loading = $derived(sources.loading.includes(group.medianId));
	const addLabel = 'Add the median ear';
	// Opened, it stays on the graph until it's closed or leaves the list, like a brand.
	$effect(() => {
		if (open) return preview.pinEars();
	});
	const showingEars = $derived(preview.shown?.target.key === earsKey(kind));
	const previewing = $derived(showingEars && preview.highlighted === null);
</script>

<div class="group-row" class:previewing role="listitem" onpointerenter={() => preview.hoverEars()}>
	<button class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
		<span class="name" class:open>{group.name}</span>
	</button>
	<span class="numbers count">{ears.length}</span>
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} title={addLabel} onclick={() => { preview.dismiss(); if (median) sources.addEntry(median); }}><Icon name="plus" size={14} /></button>
	{/if}
</div>
{#if open}
	<div role="list" class="ears">
		{#each builtEars.items as entry, index (entry.id)}
			<EntryRow {entry} {library} {sources} highlighted={showingEars && preview.highlighted === index} onhover={() => preview.hoverEars(index)} />
		{/each}
	</div>
{/if}

<style>
	.group-row {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 34px;
		margin: 0 6px;
		padding: 0 16px 0 10px;
		border-radius: 4px;
		font-size: 14.5px;
	}
	.group-row:hover {
		background: var(--surface-hover);
	}
	.group-row.previewing {
		background: var(--accent-soft);
	}
	.toggle {
		flex: 1;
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
	.chevron {
		color: var(--text-quiet);
	}
	.name {
		font-weight: 500;
	}
	.name.open {
		font-weight: 600;
		color: var(--accent);
	}
	.count {
		color: var(--text-quiet);
	}
	.add,
	.add-space {
		width: 16px;
		flex: none;
	}
	.add {
		color: var(--text-off);
	}
	.group-row:hover .add:enabled {
		color: var(--text-main);
	}
	.add:enabled:hover {
		color: var(--accent);
	}
	.ears :global(.row) {
		padding-left: 30px;
	}
</style>
