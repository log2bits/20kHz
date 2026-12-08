<script lang="ts">
	// Every filter the software has, in use or not, in a popup. Values shows what each one is
	// set to, with its type, knockout, pin and remove. Limits shows the range the software lets
	// each one take, which software like Nothing X sets band by band.
	import Select from '../ui/Select.svelte';
	import FilterTypeIcon from '../../components/FilterTypeIcon.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import { numberOrNull } from '../../lib/numberText';
	import { rangeMax, rangeMin } from '../../lib/profileEdit';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { SlotType } from '../../lib/types';
	import { knockoutText } from './knockout';
	import { PIN_TITLES } from './pinTitles';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	type View = 'values' | 'limits';
	type LimitField = 'fc' | 'gain' | 'q';
	const VIEWS: { value: View; label: string }[] = [
		{ value: 'values', label: 'Values' },
		{ value: 'limits', label: 'Limits' },
	];
	const LIMITS: { field: LimitField; label: string; unit: string }[] = [
		{ field: 'fc', label: 'Freq', unit: 'Hz' },
		{ field: 'gain', label: 'Gain', unit: 'dB' },
		{ field: 'q', label: 'Q', unit: '' },
	];
	const WIDTH = 620;

	let view = $state<View>('values');

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	const typeOptions = $derived(typeChoices.map((type) => ({ value: type, label: TYPE_LABELS[type] })));

	/** One end of a filter's own range typed in. The step, if the software has one, stays. */
	function setLimit(slot: number, field: LimitField, end: 0 | 1, text: string) {
		const range = slots[slot][field];
		const value = numberOrNull(text);
		if (!Array.isArray(range) || value === null) return;
		const next = [...range];
		next[end] = value;
		if (next[0] > next[1]) return;
		setup.editSlot(slot, { ...slots[slot], [field]: next });
	}
</script>

<Popover bind:open {anchor} label="Filter details" width={WIDTH}>
	{#snippet actions()}
		<button class="bare-icon" aria-label="Unpin all" title="Let the solver move every filter again" disabled={studio.locks.length === 0} onclick={() => studio.unlockAll()}><Icon name="pin" size={14} /></button>
	{/snippet}
	<div class="title">Filter details</div>
	<div class="view"><Segmented label="What to show" value={view} choices={VIEWS} onchange={(next) => (view = next)} /></div>

	{#if slots.length === 0}
		<p class="note">No filters yet. Add one, or set how many the software has.</p>
	{:else if view === 'values'}
		<div class="table values">
			<span class="heading">#</span><span class="heading">Type</span><span class="heading end">Freq</span><span class="heading end">Gain</span><span class="heading end">Q</span><span class="heading end" title="How much worse the fit gets with this filter off">Knock</span><span></span><span></span>
			{#each slots as _, slot (slot)}
				{@const filter = filters[slot]}
				{@const pinned = studio.isLocked(slot)}
				{@const spare = !filter || studio.isSpare(slot, filter)}
				<span class="number numbers" class:pinned>{slot + 1}</span>
				{#if !filter}
					<span class="unused">Not set yet</span><span></span><span></span><span></span><span></span>
				{:else}
					{#if typeChoices.length > 1}
						<Select ariaLabel="Filter {slot + 1} type" value={filter.type} choices={typeOptions} onchange={(type) => studio.setSlotType(slot, type as SlotType)} />
					{:else}
						<span class="type"><FilterTypeIcon type={filter.type} />{TYPE_LABELS[filter.type]}</span>
					{/if}
					<NumberInput label="Filter {slot + 1} frequency" unit="Hz" value={frequencyText(filter.frequency)} onchange={(text) => editFilter(studio, slot, 'frequency', text)} />
					<NumberInput label="Filter {slot + 1} gain" unit="dB" value={gainText(filter.gain)} onchange={(text) => editFilter(studio, slot, 'gain', text)} />
					<NumberInput label="Filter {slot + 1} Q" value={qText(filter.q)} onchange={(text) => editFilter(studio, slot, 'q', text)} />
					<span class="knock numbers">{spare ? 'unused' : knockoutText(studio, filter)}</span>
				{/if}
				<button class="bare-icon" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}><Icon name="pin" size={14} /></button>
				<button class="bare-icon" aria-label="Remove filter {slot + 1}" title="Remove this filter" onclick={() => setup.removeFilter(slot)}><Icon name="close" size={13} /></button>
			{/each}
		</div>
	{:else}
		<p class="note">The range the software lets each filter take. Most software gives every filter the same range. Some, like Nothing X, give each one its own band.</p>
		<div class="table limits">
			<span class="heading">#</span>
			{#each LIMITS as { label } (label)}<span class="heading span-two">{label}, lowest to highest</span>{/each}
			{#each slots as slot, index (index)}
				<span class="number numbers">{index + 1}</span>
				{#each LIMITS as { field, label, unit } (field)}
					{@const range = slot[field]}
					{#if Array.isArray(range)}
						<NumberInput label="Filter {index + 1} lowest {label}" {unit} value={range[0]} onchange={(text) => setLimit(index, field, 0, text)} />
						<NumberInput label="Filter {index + 1} highest {label}" {unit} value={range[1]} onchange={(text) => setLimit(index, field, 1, text)} />
					{:else}
						<span class="fixed span-two" title="The software only offers these values">{range.values.length} set values, {rangeMin(range)} to {rangeMax(range)}</span>
					{/if}
				{/each}
			{/each}
		</div>
	{/if}
</Popover>

<style>
	.view {
		width: 180px;
		margin-bottom: 10px;
	}
	.note {
		margin: 0 0 10px;
		color: var(--text-quiet);
		line-height: 1.4;
	}
	.table {
		display: grid;
		align-items: center;
		gap: 4px 8px;
		max-height: min(60vh, 520px);
		overflow-y: auto;
	}
	.values {
		grid-template-columns: 22px 130px minmax(0, 1fr) 84px 64px 56px 20px 20px;
	}
	.limits {
		grid-template-columns: 22px repeat(6, minmax(0, 1fr));
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.span-two {
		grid-column: span 2;
	}
	.end {
		text-align: right;
	}
	.number {
		color: var(--text-quiet);
	}
	.type {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-quiet);
	}
	.knock,
	.unused,
	.fixed {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.knock {
		text-align: right;
	}
	.unused {
		grid-column: span 5;
	}
	.pinned,
	.pinned:hover {
		color: var(--locked);
	}
	/* Boxes show only under the pointer or while typing, as in the panel's list, so the
	   values read as a table rather than a form. */
	.table :global(.number-input),
	.table :global(.select) {
		background: none;
		border-color: transparent;
	}
	.table :global(.number-input:hover),
	.table :global(.select:hover),
	.table :global(.number-input:focus-within) {
		border-color: var(--line-strong);
		background: var(--field);
	}
	.table :global(.number-input:focus-within) {
		border-color: var(--accent);
	}
</style>
