<script lang="ts">
	// The list of nodes to add, by group, on the left where Compare keeps the library.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import { NODE_GROUP_COLORS } from './nodeKinds';
	import type { PaletteGroup } from './paletteEntries';
	import type { DeviceMode } from '../../lib/deviceMode.svelte';

	let { groups, onswitch }: { groups: PaletteGroup[]; onswitch: (mode: DeviceMode) => void } = $props();
</script>

<aside class="palette" aria-label="Add node">
	<div class="mode"><ModeSwitch {onswitch} /></div>
	<h2>Add node</h2>
	{#each groups as group (group.group)}
		<h3 style:color={NODE_GROUP_COLORS[group.group]}>{group.label}</h3>
		{#each group.entries as entry (entry.label)}
			<button class="entry" disabled={entry.disabled} title={entry.title} onclick={entry.run}>{entry.label}</button>
		{/each}
	{/each}
</aside>

<style>
	.palette {
		width: 330px;
		flex: none;
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow-y: auto;
		padding-bottom: 16px;
		background: var(--surface-1);
		border-right: 1px solid var(--line-soft);
	}
	.mode {
		padding: 14px 14px 6px;
	}
	h2 {
		margin: 10px 16px 2px;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	h3 {
		margin: 12px 16px 2px;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.entry {
		display: block;
		margin: 0 8px;
		padding: 0 8px;
		height: 28px;
		border: 0;
		border-radius: 4px;
		background: none;
		text-align: left;
	}
	.entry:hover:not(:disabled) {
		background: var(--surface-hover);
	}
	.entry:disabled {
		color: var(--text-off);
	}
</style>
