<script lang="ts">
	// The filters in use as a strip under the graph, one column each, the way a hardware EQ
	// lays out its bands. Numbers are typed in place, and clicking a column picks its handle on
	// the graph. Every filter, with its type, knockout and its own limits, is in the details popup.
	import Section from '../ui/Section.svelte';
	import FilterTypeIcon from '../ui/FilterTypeIcon.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import FilterDetails from './FilterDetails.svelte';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Setup } from '../../lib/setup.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import { PIN_TITLES } from './pinTitles';
	import type { Filter } from '../../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const cutsOnlyNote = $derived(studio.cutsOnly ? 'No preamp, and the volume avoids clipping, so gains stay at 0 dB or below.' : undefined);

	const KNOBS = [
		{ key: 'frequency', label: 'Freq', unit: 'Hz', text: (filter: Filter) => frequencyText(filter.frequency) },
		{ key: 'gain', label: 'Gain', unit: 'dB', text: (filter: Filter) => gainText(filter.gain) },
		{ key: 'q', label: 'Q', unit: '', text: (filter: Filter) => qText(filter.q) },
	] as const;

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);
</script>

<Section title="Filters" aside={slots.length > 0 ? `${inUse} of ${slots.length}` : undefined}>
	{#snippet actions()}
		<button class="text-button" disabled={inUse === 0} title="Put every filter back at 0 dB, with Auto EQ off" onclick={() => studio.resetFilters()}>Reset</button>
		<button class="text-button" disabled={!setup.profile} title="Add a peak by hand. It's pinned, so drag it where you want it." onclick={() => setup.addFilter()}>Add</button>
		<button bind:this={detailsButton} class="bare-icon details" class:open={showDetails} disabled={!setup.profile} aria-label="Filter details" title="Every filter's type, knockout and own limits" onclick={() => (showDetails = !showDetails)}>
			<Icon name="sliders" size={15} />
		</button>
	{/snippet}
	{#if !setup.profile}
		<p class="note">Pick EQ software on the left, and its filters show up here.</p>
	{:else if rows.length === 0}
		<p class="note">{slots.length === 0 ? 'No filters yet. Add one, or set how many the software has.' : 'No filters in use yet.'}</p>
	{:else}
		<div class="strip" role="table" aria-label="Filters" style:--filters={rows.length}>
			<span class="label" role="rowheader"></span>
			{#each rows as slot (slot)}
				{@const pinned = studio.isLocked(slot)}
				<div class="cell head" class:picked={studio.selectedSlot === slot} class:idle={isIdle(filters[slot])} role="columnheader">
					{#if studio.autoEq}
						<button class="bare-icon pin" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
							<Icon name="pin" size={12} />
						</button>
					{/if}
					<span class="type" title={TYPE_LABELS[filters[slot].type]}><FilterTypeIcon type={filters[slot].type} /></span>
					<span class="number numbers" class:pinned>{slot + 1}</span>
				</div>
			{/each}
			{#each KNOBS as knob (knob.key)}
				<span class="label" role="rowheader" title={knob.key === 'gain' ? cutsOnlyNote : undefined}>{knob.label}</span>
				{#each rows as slot (slot)}
					{@const filter = filters[slot]}
					<div class="cell" class:picked={studio.selectedSlot === slot} class:idle={isIdle(filter)} role="cell" tabindex="-1" onpointerdown={() => (studio.selectedSlot = slot)}>
						<NumberInput label="Filter {slot + 1} {knob.label}" unit={knob.unit} value={knob.text(filter)} onchange={(text) => editFilter(studio, slot, knob.key, text)} />
					</div>
				{/each}
			{/each}
		</div>
	{/if}
</Section>

<FilterDetails {studio} {setup} anchor={detailsButton} bind:open={showDetails} />

<style>
	.details.open {
		color: var(--text-main);
	}
	.details {
		width: 24px;
		height: 24px;
	}
	.note {
		margin: 0;
	}
	.strip {
		display: grid;
		grid-template-columns: 40px repeat(var(--filters), minmax(76px, 104px));
		grid-auto-rows: 26px;
		overflow-x: auto;
		margin: 0 calc(-1 * var(--space-4));
	}
	.label {
		align-self: center;
		padding-left: var(--space-4);
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.cell {
		display: flex;
		align-items: center;
		padding: 0 var(--space-1);
	}
	.picked {
		background: var(--accent-soft);
	}
	/* A filter at 0 dB does nothing, so it sits back until it's picked or hovered. */
	.idle:not(.picked):not(:hover):not(:focus-within) {
		opacity: var(--idle-opacity);
	}
	/* Lined up on the right, with the numbers under it. */
	.head {
		justify-content: flex-end;
		gap: var(--space-3);
		padding: 0 var(--space-4) 0 var(--space-2);
		border-radius: var(--radius-control) var(--radius-control) 0 0;
	}
	.number {
		color: var(--text-quiet);
	}
	.type {
		display: flex;
		color: var(--text-quiet);
	}
	/* The pin shows on the column under the pointer, and always once it's pinned. */
	.pin {
		margin-right: auto;
		opacity: 0;
	}
	.head:hover .pin,
	.pin:focus-visible,
	.pin.pinned {
		opacity: 1;
	}
	.pinned,
	.pinned:hover {
		color: var(--locked);
	}
	/* Fields only show their box under the pointer or while typing, so the strip reads as a
	   table rather than a form. */
	.cell :global(.number-input) {
		width: 100%;
		padding: 0 4px;
		background: none;
		border-color: transparent;
	}
	.cell:hover :global(.number-input),
	.cell :global(.number-input:focus-within) {
		border-color: var(--line-strong);
		background: var(--field);
	}
	.cell :global(.number-input:focus-within) {
		border-color: var(--accent);
	}
</style>
