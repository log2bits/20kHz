<script lang="ts">
	// Every filter in use, one dense row each, under the graph. Numbers are typed in place,
	// clicking a row picks its handle on the graph, and filters the solver left unused stay
	// out of the way.
	import Select from '../ui/Select.svelte';
	import FilterTypeIcon from '../../components/FilterTypeIcon.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Setup } from '../../lib/setup.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import type { Filter, SlotType } from '../../lib/types';
	import { PIN_TITLES } from './pinTitles';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	/** Knockouts below this change in rms z read as a dash. */
	const NEGLIGIBLE_KNOCKOUT = 0.005;

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	const cutsOnlyNote = $derived(studio.cutsOnly ? 'No preamp, and the volume avoids clipping, so gains stay at 0 dB or below.' : undefined);

	/** The report can list filters in another order, so they're matched up by value. */
	function knockout(filter: Filter): string {
		const match = studio.report?.filters.find((entry) => Math.abs(entry.filter.frequency - filter.frequency) < 0.01 && Math.abs(entry.filter.gain - filter.gain) < 0.001);
		const rise = match?.knockout_rms_z ?? null;
		return rise === null || rise < NEGLIGIBLE_KNOCKOUT ? '-' : `+${rise.toFixed(2)}`;
	}
</script>

<section class="filters" aria-label="Filters">
	<header>
		<h2>Filters</h2>
		{#if slots.length > 0}<span class="count numbers">{inUse} of {slots.length} in use</span>{/if}
		<span class="spacer"></span>
		<button class="text-button" disabled={!setup.profile} title="Add a peak by hand. It's pinned, so drag it where you want it." onclick={() => setup.addFilter()}>Add</button>
		<button class="text-button" disabled={!studio.request} title="Search again from scratch with a new seed, with any pins held. Each press can give a different EQ." onclick={() => studio.solveFromScratch()}>Re-solve</button>
		<button class="text-button" disabled={studio.locks.length === 0} title="Let the solver move every filter again" onclick={() => studio.unlockAll()}>Unpin all</button>
	</header>
	{#if !setup.profile}
		<p class="note">Pick EQ software on the left, and its filters show up here.</p>
	{:else if rows.length === 0}
		<p class="note">{slots.length === 0 ? 'No filters yet. Add one, or set how many the software has.' : 'No filters in use yet.'}</p>
	{:else}
		<div class="table" role="table" aria-label="Filters">
			<div class="row heading" role="row">
				<span role="columnheader">#</span>
				<span role="columnheader">Type</span>
				<span role="columnheader" class="end">Freq</span>
				<span role="columnheader" class="end" title={cutsOnlyNote}>Gain</span>
				<span role="columnheader" class="end">Q</span>
				<span role="columnheader" class="end" title="How much worse the fit gets with this filter off">Knock</span>
				<span></span>
				<span></span>
				<span></span>
			</div>
			{#each rows as slot (slot)}
				{@const filter = filters[slot]}
				{@const pinned = studio.isLocked(slot)}
				<div class="row" class:picked={studio.selectedSlot === slot} role="row" tabindex="-1" onpointerdown={() => (studio.selectedSlot = slot)}>
					<span class="number numbers" class:pinned>{slot + 1}</span>
					{#if typeChoices.length > 1}
						<Select ariaLabel="Filter {slot + 1} type" value={filter.type} choices={typeChoices.map((type) => ({ value: type, label: TYPE_LABELS[type] }))} onchange={(type) => studio.setSlotType(slot, type as SlotType)} />
					{:else}
						<span class="type"><FilterTypeIcon type={filter.type} />{TYPE_LABELS[filter.type]}</span>
					{/if}
					<NumberInput label="Filter {slot + 1} frequency" unit="Hz" value={frequencyText(filter.frequency)} onchange={(text) => editFilter(studio, slot, 'frequency', text)} />
					<NumberInput label="Filter {slot + 1} gain" unit="dB" value={gainText(filter.gain)} onchange={(text) => editFilter(studio, slot, 'gain', text)} />
					<NumberInput label="Filter {slot + 1} Q" value={qText(filter.q)} onchange={(text) => editFilter(studio, slot, 'q', text)} />
					<span class="knock numbers">{knockout(filter)}</span>
					<span></span>
					<button class="bare-icon" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
						<Icon name="pin" size={14} />
					</button>
					<button class="bare-icon" aria-label="Remove filter {slot + 1}" title="Remove this filter" onclick={() => setup.removeFilter(slot)}><Icon name="close" size={13} /></button>
				</div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.filters {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		border-top: 1px solid var(--line-soft);
	}
	header {
		flex: none;
		display: flex;
		align-items: center;
		gap: 4px;
		height: 36px;
		padding: 0 10px 0 16px;
	}
	h2 {
		margin: 0 8px 0 0;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.count {
		color: var(--text-quiet);
	}
	.spacer {
		flex: 1;
	}
	.note {
		margin: 4px 16px;
		color: var(--text-quiet);
	}
	.table {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 6px 8px;
	}
	.row {
		display: grid;
		grid-template-columns: 28px 132px 104px 92px 72px 64px minmax(0, 1fr) 20px 20px;
		align-items: center;
		column-gap: 10px;
		height: 32px;
		padding: 0 10px;
		border-radius: var(--radius-control);
	}
	.row:not(.heading):hover {
		background: var(--surface-hover);
	}
	.picked,
	.picked:not(.heading):hover {
		background: var(--accent-soft);
	}
	.heading {
		height: 26px;
		color: var(--text-quiet);
		font-size: var(--size-small);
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
	.knock {
		text-align: right;
		color: var(--text-quiet);
	}
	.pinned,
	.pinned:hover {
		color: var(--locked);
	}
	/* Fields in the table only show their box under the pointer or while typing, so the rows
	   read as a table rather than a form. */
	.row :global(.number-input),
	.row :global(.select) {
		background: none;
		border-color: transparent;
	}
	.row:hover :global(.number-input),
	.row:hover :global(.select),
	.row :global(.number-input:focus-within) {
		border-color: var(--line-strong);
		background: var(--field);
	}
	.row :global(.number-input:focus-within) {
		border-color: var(--accent);
	}
</style>
