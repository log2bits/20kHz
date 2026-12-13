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
	/** Already at 0 dB and free, so there's nothing to reset. */
	const atStart = $derived(!!filter && !pinned && filter.gain === 0);
</script>

{#if filter}
	<!-- The graph's handle popover is its floating card, so this is the panel inside it. -->
	<div class="filter-popover panel floating">
		<div class="title-row">
			<span class="label">Filter {slot + 1}</span>
			<span class="end inline">
				<button class="control quiet square" disabled={atStart} aria-label="Reset filter {slot + 1}" title="Reset to 0 dB" onclick={() => studio.resetFilter(slot)}>
					<Icon name="reset" size={14} />
				</button>
				<button class="control quiet square" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
					<Icon name="pin" size={14} />
				</button>
				<button class="control quiet square" aria-label="Remove filter {slot + 1}" title="Remove (Delete)" onclick={onremove}><Icon name="trash" size={14} /></button>
				<button class="control quiet square" aria-label="Close" onclick={() => (studio.selectedSlot = null)}><Icon name="close" size={14} /></button>
			</span>
		</div>
		<div class="stack">
			{#if typeChoices.length > 1}
				<div class="pills" role="radiogroup" aria-label="Filter {slot + 1} type" use:slidingHighlight>
					{#each typeChoices as type (type)}
						<button class="pill" role="radio" aria-checked={filter.type === type} class:on={filter.type === type} title={TYPE_LABELS[type]} onclick={() => studio.setSlotType(slot, type as SlotType)}>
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
		</div>
		<p class="note">Drag the handle to move it, and scroll on it to change its Q. Click an empty spot on the graph to add a filter.</p>
	</div>
{/if}

<style>
	.filter-popover {
		width: 256px;
		font-size: var(--size-body);
		--field-label-width: 72px;
	}
	.label {
		flex: 1;
		min-width: 0;
	}
	.pinned,
	.pinned:hover:not(:disabled) {
		color: var(--locked);
	}
	.pill {
		padding: 0;
	}
</style>
