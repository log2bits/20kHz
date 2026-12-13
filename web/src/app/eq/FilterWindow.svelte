<script lang="ts">
	// The filters as a table in a floating window, opened from the Filters button over the EQ
	// graph. One row per filter, typed in place, with the preamp under them and a button to copy
	// the lot as text. Clicking a row picks its handle on the graph.
	import Popover from '../ui/Popover.svelte';
	import FilterTypeIcon from '../ui/FilterTypeIcon.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { editFilter, frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import { exportPreset } from '../../lib/core';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import { PIN_TITLES } from './pinTitles';
	import type { Filter } from '../../lib/types';

	let { studio, setup, player, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; player: Player; anchor: HTMLElement | null; open?: boolean } = $props();

	const WIDTH = 400;
	const COPIED_MS = 1200;

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const preamp = $derived(studio.heard?.preamp ?? 0);

	function remove(slot: number) {
		studio.selectedSlot = null;
		setup.removeFilter(slot);
	}
	const cutsOnlyNote = $derived(studio.cutsOnly ? 'No preamp, and the volume avoids clipping, so gains stay at 0 dB or below.' : undefined);

	const KNOBS = [
		{ key: 'frequency', label: 'Freq', unit: 'Hz', text: (filter: Filter) => frequencyText(filter.frequency) },
		{ key: 'gain', label: 'Gain', unit: 'dB', text: (filter: Filter) => gainText(filter.gain) },
		{ key: 'q', label: 'Q', unit: '', text: (filter: Filter) => qText(filter.q) },
	] as const;

	let copied = $state(false);
	async function copy() {
		const solution = studio.solution;
		const profile = studio.inputs.profile;
		if (!solution || !profile) return;
		await navigator.clipboard.writeText(exportPreset({ preamp: solution.preamp, filters: solution.filters.filter((filter) => !isIdle(filter)) }, 'apo', profile.sample_rate));
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}
</script>

<Popover bind:open {anchor} side="below" label="Filters" title="Filters" width={WIDTH}>
	{#snippet actions()}
		{#if slots.length > 0}<span class="aside count">{inUse} of {slots.length} in use</span>{/if}
		<button class="control quiet square" disabled={!setup.profile} aria-label="Add a filter" title="Add a peak by hand. It's pinned, so drag it where you want it." onclick={() => setup.addFilter()}><Icon name="plus" size={15} /></button>
	{/snippet}
	<!-- With No EQ playing, the filters are faded. Touching one plays the preset again. -->
	<div class="stack" class:bypassed={!player.eqOn} onpointerdowncapture={() => (player.eqOn = true)} onfocusin={() => (player.eqOn = true)}>
		{#if !setup.profile}
			<p class="note">Choose your EQ software to see its filters.</p>
		{:else if rows.length === 0}
			<p class="note">{slots.length === 0 ? 'No filters yet. Add one, or set how many the software has.' : 'No filters in use yet.'}</p>
		{:else}
			<div class="table stack" role="table" aria-label="Filters">
				<div class="list-row filter-row" role="row">
					<span class="column-heading" role="columnheader"></span>
					<span class="column-heading" role="columnheader">Type</span>
					{#each KNOBS as knob (knob.key)}
						<span class="column-heading" role="columnheader" title={knob.key === 'gain' ? cutsOnlyNote : undefined}>{knob.label}</span>
					{/each}
					<span class="column-heading" role="columnheader"></span>
				</div>
				{#each rows as slot (slot)}
					{@const filter = filters[slot]}
					{@const pinned = studio.isLocked(slot)}
					<div class="list-row action filter-row" class:picked={studio.selectedSlot === slot} class:idle={isIdle(filter)} role="row" tabindex="-1" onpointerdown={() => (studio.selectedSlot = slot)}>
						<button class="bare-icon pin" class:pinned aria-pressed={pinned} aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLES.pinned : PIN_TITLES.loose} onclick={() => studio.togglePin(slot)}>
							<span class="number numbers">{slot + 1}</span>
							<Icon name="pin" size={11} />
						</button>
						<span class="type" role="cell" title={TYPE_LABELS[filter.type]}><FilterTypeIcon type={filter.type} /></span>
						{#each KNOBS as knob (knob.key)}
							<span role="cell"><NumberInput label="Filter {slot + 1} {knob.label}" unit={knob.unit} value={knob.text(filter)} onchange={(text) => editFilter(studio, slot, knob.key, text)} /></span>
						{/each}
						<button class="bare-icon remove" aria-label="Remove filter {slot + 1}" title="Remove this filter" onclick={() => remove(slot)}><Icon name="close" size={12} /></button>
					</div>
				{/each}
			</div>
			<div class="divider"></div>
			<div class="list-row" title={cutsOnlyNote}>
				<span class="quiet">Preamp</span>
				<span class="numbers end">{preamp.toFixed(1)} dB</span>
			</div>
		{/if}
		<div class="inline">
			<button class="control quiet" disabled={inUse === 0} title="Put every filter back at 0 dB" onclick={() => studio.resetFilters()}>Reset</button>
			<button class="control quiet end" disabled={!studio.solution} onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copied' : 'Copy as text'}</button>
		</div>
	</div>
</Popover>

<style>
	.bypassed .table {
		opacity: var(--idle-opacity);
	}
	.count {
		font-size: var(--size-small);
	}
	.table {
		max-height: 50vh;
		overflow-y: auto;
	}
	/* The table's columns: the pin and number, the type, the three knobs, and remove. */
	.filter-row {
		display: grid;
		grid-template-columns: 40px 32px 1fr 1fr 0.8fr 24px;
		gap: var(--gap);
	}
	.filter-row.idle {
		color: var(--text-quiet);
	}
	.quiet {
		color: var(--text-quiet);
	}
	.pin {
		gap: var(--gap);
		justify-content: flex-start;
	}
	.pin :global(svg) {
		opacity: 0;
	}
	.pin.pinned :global(svg),
	.filter-row:hover .pin :global(svg) {
		opacity: 1;
	}
	.pin.pinned {
		color: var(--text-main);
	}
	.type {
		display: flex;
		color: var(--text-quiet);
	}
	.remove {
		opacity: 0;
	}
	.filter-row:hover .remove,
	.remove:focus-visible {
		opacity: 1;
	}
</style>
