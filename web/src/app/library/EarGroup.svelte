<script lang="ts">
	// One group of human ear responses, listed like a brand.
	// Hovering it draws all of them and their average, opening it lists each ear, and + adds the
	// band most ears fall in.
	import Icon from '../ui/Icon.svelte';
	import EntryRow from './EntryRow.svelte';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import type { EarGroup } from '../../lib/ears';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { earsKey, type Preview } from './preview.svelte';

	let {
		library,
		sources,
		preview,
		group,
		active = true,
	}: {
		library: Library;
		sources: Sources;
		preview: Preview;
		group: EarGroup;
		/** False while the list it's in is hidden for another kind, so it stays open but off the graph. */
		active?: boolean;
	} = $props();

	let open = $state(false);
	const ears = $derived(sources.earEntriesOf(group));
	/** --row-height in theme.css, which EntryRow uses. */
	const EAR_ROW_PX = 30;
	const NOTHING_BUILT: typeof ears = [];
	const builtEars = builtInSteps(() => (open ? ears : NOTHING_BUILT), EAR_ROW_PX);
	const added = $derived(library.isAdded(group.spreadId));
	const loading = $derived(sources.loading.includes(group.spreadId));
	const addLabel = 'Add the band most ears fall in, 10th to 90th percentile';
	// Opened, it stays on the graph until it's closed or leaves the list, like a brand.
	$effect(() => {
		if (open && active) return preview.pinEars(group);
	});
	const showingEars = $derived(preview.shown?.target.key === earsKey(group));
	const previewing = $derived(showingEars && preview.highlighted === null);
</script>

<div class="group-row" class:previewing role="listitem" onpointerenter={() => preview.hoverEars(group)}>
	<button class="toggle" aria-expanded={open} title={group.about} onclick={() => (open = !open)}>
		<span class="chevron"><Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} /></span>
		<span class="name" class:open>{group.name}</span>
	</button>
	<span class="numbers count">{ears.length}</span>
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={() => { preview.dismiss(); sources.addEarSpread(group); }}><Icon name="plus" size={14} /></button>
	{/if}
</div>
{#if open}
	<div role="list" class="ears">
		{#each builtEars.items as entry, index (entry.id)}
			<EntryRow {entry} {library} {sources} highlighted={showingEars && preview.highlighted === index} onhover={() => preview.hoverEars(group, index)} />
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
		border-radius: var(--radius-control);
		font-size: var(--size-heading);
	}
	.group-row:hover {
		background: var(--surface-hover);
	}
	.group-row.previewing {
		background: var(--surface-hover);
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
