<script lang="ts">
	// The picked filter's settings, floating beside its handle on the graph: its type, where it
	// sits, and a pin to hold it there while the others fit around it.
	import FilterTypeIcon from '../ui/FilterTypeIcon.svelte';
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { slidingHighlight } from '../ui/slidingHighlight';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Studio } from '../../lib/studio.svelte';
	import type { SlotType } from '../../lib/types';
	import { PIN_TITLES } from './pinTitles';

	let { studio, filterSlot, onremove }: { studio: Studio; filterSlot: number; onremove: () => void } = $props();
	const slot = $derived(filterSlot);

	const filter = $derived(studio.shown?.filters[slot]);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	const pinned = $derived(studio.isLocked(slot));
	const start = $derived(studio.startingFilter(slot));
	const atStart = $derived(
		!!filter && !!start && !pinned && filter.type === start.type && filter.frequency === start.frequency && filter.gain === start.gain && filter.q === start.q,
	);
</script>

{#if filter}
	<div class="filter-popover">
		<div class="head">
			<span class="title">Filter {slot + 1}</span>
			<button class="bare-icon" disabled={atStart} aria-label="Reset filter {slot + 1}" title="Reset to 0 dB" onclick={() => studio.resetFilter(slot)}>
				<Icon name="reset" size={14} />
			</button>
			{#if studio.autoEq}
				<button class="bare-icon pin" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
					<Icon name="pin" size={14} />
				</button>
			{/if}
			<button class="bare-icon" aria-label="Remove filter {slot + 1}" title="Remove (Delete)" onclick={onremove}><Icon name="trash" size={14} /></button>
			<button class="bare-icon" aria-label="Close" onclick={() => (studio.selectedSlot = null)}><Icon name="close" size={13} /></button>
		</div>
		{#if typeChoices.length > 1}
			<div class="types" role="radiogroup" aria-label="Filter {slot + 1} type" use:slidingHighlight>
				{#each typeChoices as type (type)}
					<button role="radio" aria-checked={filter.type === type} class:on={filter.type === type} title={TYPE_LABELS[type]} onclick={() => studio.setSlotType(slot, type as SlotType)}>
						<FilterTypeIcon {type} />
					</button>
				{/each}
			</div>
		{/if}
		<Field label="Frequency">
			<NumberInput label="Filter {slot + 1} frequency" unit="Hz" value={frequencyText(filter.frequency)} onchange={(text) => editFilter(studio, slot, 'frequency', text)} />
		</Field>
		<Field label="Gain">
			<NumberInput label="Filter {slot + 1} gain" unit="dB" value={gainText(filter.gain)} onchange={(text) => editFilter(studio, slot, 'gain', text)} />
		</Field>
		<Field label="Q">
			<NumberInput label="Filter {slot + 1} Q" value={qText(filter.q)} onchange={(text) => editFilter(studio, slot, 'q', text)} />
		</Field>
		<p class="note">Drag the handle to move it, and scroll on it to change its Q. Click an empty spot on the graph to add a filter.</p>
	</div>
{/if}

<style>
	.filter-popover {
		width: 232px;
		padding: 10px 12px 12px;
		font-size: var(--size-body);
		--field-label-width: 70px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 6px;
	}
	.title {
		flex: 1;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.pinned {
		color: var(--locked);
	}
	.pinned:hover {
		color: var(--locked);
	}
	/* Drawn like the app's other switches, as in Segmented. */
	.types {
		display: flex;
		height: 26px;
		gap: 2px;
		padding: 2px;
		margin-bottom: 4px;
		background: var(--field);
		border-radius: var(--radius-control);
	}
	.types button {
		flex: 1;
		display: grid;
		place-items: center;
		border: 0;
		background: none;
		color: var(--text-quiet);
	}
	.types button:hover {
		color: var(--text-main);
	}
	.types .on {
		color: var(--text-main);
	}
	.note {
		margin: 8px 0 0;
	}
</style>
