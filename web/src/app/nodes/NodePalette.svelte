<script lang="ts">
	// The list of nodes to add, by group, on the left where the Library keeps its search.
	import { NODE_GROUP_COLORS } from './nodeKinds';
	import type { PaletteGroup } from './paletteEntries';

	let { groups }: { groups: PaletteGroup[] } = $props();
</script>

<aside class="side-panel panel" aria-label="Add node">
	<header class="title-row"><h2>Add node</h2></header>
	<div class="groups">
		{#each groups as group (group.label)}
			<section class="stack" aria-label={group.label}>
				<h3 class="caption-row overline" style:color={group.group === 'template' ? 'var(--text-quiet)' : NODE_GROUP_COLORS[group.group]}>{group.label}</h3>
				{#each group.entries as entry (entry.label)}
					<button class="list-row" disabled={entry.disabled} title={entry.title} onclick={entry.run}><span class="label">{entry.label}</span></button>
				{/each}
			</section>
		{/each}
	</div>
</aside>

<style>
	h2 {
		margin: 0;
		font: inherit;
	}
	/* The groups scroll under the title, a group apart. */
	.groups {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--group);
		overflow-y: auto;
	}
</style>
