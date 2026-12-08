<script lang="ts">
	// The filters in use, one compact row each, in the EQ panel under the result. Numbers are
	// typed in place, and clicking a row picks its handle on the graph. Every filter, with its
	// type, knockout and its own limits, is in the details popup.
	import FilterTypeIcon from '../../components/FilterTypeIcon.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import FilterDetails from './FilterDetails.svelte';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Setup } from '../../lib/setup.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import { PIN_TITLES } from './pinTitles';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const cutsOnlyNote = $derived(studio.cutsOnly ? 'No preamp, and the volume avoids clipping, so gains stay at 0 dB or below.' : undefined);

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);
</script>

<section class="filter-list" aria-label="Filters">
	<div class="head">
		<h3 class="inline-title">Filters</h3>
		{#if slots.length > 0}<span class="count">{inUse} of {slots.length}</span>{/if}
		<span class="spacer"></span>
		<button class="text-button" disabled={!setup.profile} title="Add a peak by hand. It's pinned, so drag it where you want it." onclick={() => setup.addFilter()}>Add</button>
		<button class="text-button" disabled={!studio.request} title="Search again from scratch with a new seed, with any pins held. Each press can give a different EQ." onclick={() => studio.solveFromScratch()}>Re-solve</button>
		<button bind:this={detailsButton} class="bare-icon details" class:open={showDetails} disabled={!setup.profile} aria-label="Filter details" title="Every filter's type, knockout and own limits" onclick={() => (showDetails = !showDetails)}>
			<Icon name="sliders" size={15} />
		</button>
	</div>
	{#if !setup.profile}
		<p class="note">Pick EQ software above, and its filters show up here.</p>
	{:else if rows.length === 0}
		<p class="note">{slots.length === 0 ? 'No filters yet. Add one, or set how many the software has.' : 'No filters in use yet.'}</p>
	{:else}
		<div class="table" role="table" aria-label="Filters">
			<div class="row heading" role="row">
				<span role="columnheader">#</span>
				<span role="columnheader"><span class="hidden">Type</span></span>
				<span role="columnheader" class="end">Freq</span>
				<span role="columnheader" class="end" title={cutsOnlyNote}>Gain</span>
				<span role="columnheader" class="end">Q</span>
				<span></span>
			</div>
			{#each rows as slot (slot)}
				{@const filter = filters[slot]}
				{@const pinned = studio.isLocked(slot)}
				<div class="row" class:picked={studio.selectedSlot === slot} role="row" tabindex="-1" onpointerdown={() => (studio.selectedSlot = slot)}>
					<span class="number numbers" class:pinned>{slot + 1}</span>
					<span class="type" title={TYPE_LABELS[filter.type]}><FilterTypeIcon type={filter.type} /></span>
					<NumberInput label="Filter {slot + 1} frequency" unit="Hz" value={frequencyText(filter.frequency)} onchange={(text) => editFilter(studio, slot, 'frequency', text)} />
					<NumberInput label="Filter {slot + 1} gain" unit="dB" value={gainText(filter.gain)} onchange={(text) => editFilter(studio, slot, 'gain', text)} />
					<NumberInput label="Filter {slot + 1} Q" value={qText(filter.q)} onchange={(text) => editFilter(studio, slot, 'q', text)} />
					<button class="bare-icon pin" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
						<Icon name="pin" size={13} />
					</button>
				</div>
			{/each}
		</div>
	{/if}
</section>

<FilterDetails {studio} {setup} anchor={detailsButton} bind:open={showDetails} />

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 2px;
		margin-bottom: 6px;
	}
	.head .inline-title {
		margin: 0 8px 0 0;
	}
	.count {
		color: var(--text-quiet);
	}
	.spacer {
		flex: 1;
	}
	.details.open {
		color: var(--text-main);
	}
	.details {
		width: 24px;
		height: 24px;
	}
	.note {
		margin: 0;
		color: var(--text-quiet);
	}
	.table {
		margin: 0 -8px;
	}
	.row {
		display: grid;
		grid-template-columns: 18px 18px minmax(0, 1fr) 72px 54px 20px;
		align-items: center;
		column-gap: 6px;
		height: 30px;
		padding: 0 8px;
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
		height: 22px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.end {
		text-align: right;
	}
	.hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
	.number {
		color: var(--text-quiet);
	}
	.type {
		display: flex;
		color: var(--text-quiet);
	}
	/* The pin shows on the row under the pointer, and always once it's pinned. */
	.pin {
		opacity: 0;
	}
	.row:hover .pin,
	.pin:focus-visible,
	.pin.pinned {
		opacity: 1;
	}
	.pinned,
	.pinned:hover {
		color: var(--locked);
	}
	/* Fields only show their box under the pointer or while typing, so the rows read as a
	   table rather than a form. */
	.row :global(.number-input) {
		padding: 0 4px;
		background: none;
		border-color: transparent;
	}
	.row:hover :global(.number-input),
	.row :global(.number-input:focus-within) {
		border-color: var(--line-strong);
		background: var(--field);
	}
	.row :global(.number-input:focus-within) {
		border-color: var(--accent);
	}
</style>
