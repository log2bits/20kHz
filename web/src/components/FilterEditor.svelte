<script lang="ts">
	// The picked filter's knobs, floating beside its handle on the graph. It looks like any
	// floating panel, but the graph places it, next to the handle.
	import FilterTypeIcon from './FilterTypeIcon.svelte';
	import IconButton from '../ui/IconButton.svelte';
	import FilterKnobs from './FilterKnobs.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import { TYPE_LABELS } from '../lib/filterKnobs';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { SlotType } from '../lib/types';

	let { studio, setup, filterSlot }: { studio: Studio; setup: Setup; filterSlot: number } = $props();
	const slot = $derived(filterSlot);

	const filter = $derived(studio.shown?.filters[slot]);
	const limits = $derived(setup.slots[slot]);
	const typeChoices = $derived((studio.inputs.profile?.type_choices ?? []).map((choice) => ({ value: choice, label: TYPE_LABELS[choice] })));
	const pinned = $derived(studio.isLocked(slot));
</script>

{#if filter && limits}
	<div class="head">
		<span class="name">Filter {slot + 1}</span>
		{#if typeChoices.length > 0}
			<Segmented label="Filter {slot + 1} type" choices={typeChoices} value={filter.type} onchange={(choice) => studio.setSlotType(slot, choice as SlotType)}>
				{#snippet icon(choice)}<FilterTypeIcon type={choice} />{/snippet}
			</Segmented>
		{:else}
			<span class="type" title={TYPE_LABELS[filter.type]}><FilterTypeIcon type={filter.type} /></span>
		{/if}
		<div class="icons">
			<IconButton
				icon="pin"
				label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}"
				title={pinned ? 'Pinned. The others fit around it. Click to let the solver move it.' : 'Pin it here and fit the others around it'}
				pressed={pinned}
				onclick={() => studio.togglePin(slot)}
			/>
			<IconButton icon="cross" label="Close" onclick={() => (studio.selectedSlot = null)} />
		</div>
	</div>
	<div class="knobs">
		<FilterKnobs {studio} {slot} {filter} {limits} />
	</div>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		padding: var(--pad) var(--pad) var(--pad) calc(var(--pad) * 2);
		border-bottom: 1px solid var(--line);
		background: var(--background-a);
		--field: var(--background-b);
	}
	.name {
		font-size: var(--title-size);
		font-weight: 600;
		white-space: nowrap;
	}
	.type {
		display: grid;
		color: var(--muted);
	}
	.icons {
		display: flex;
		gap: 4px;
		margin-left: auto;
	}
	/* The fields fill the popover's width but don't set it, since an input asks for room for
	   about 20 letters. The header sets the width. */
	.knobs {
		width: 0;
		min-width: 100%;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: var(--space-stack) var(--pad);
	}
</style>
