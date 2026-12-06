<script lang="ts">
	// The filters in use, one compact row each. Click a row to turn its knobs on the graph. The
	// full table, with types, limits and order, opens beside the panel.
	import Section from '../../ui/Section.svelte';
	import Icon from '../../ui/Icon.svelte';
	import FilterTypeIcon from '../FilterTypeIcon.svelte';
	import FilterTablePanel from './FilterTablePanel.svelte';
	import ImportPresetPanel from './ImportPresetPanel.svelte';
	import { frequencyText, gainText, qText, TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Setup } from '../../lib/setup.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	let showTable = $state(false);
	let showImport = $state(false);
	let tableButton = $state<HTMLButtonElement | null>(null);
	let importButton = $state<HTMLButtonElement | null>(null);

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	/** Filters the solver left unused stay out of the list. */
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);

	function pick(slot: number) {
		studio.selectedSlot = studio.selectedSlot === slot ? null : slot;
	}
</script>

<Section title="Filters" help="filters" count={slots.length > 0 ? `${inUse}/${slots.length}` : undefined}>
	{#if !setup.profile}
		<p class="panel-note">Pick EQ software above, and its filters show up here.</p>
	{:else if rows.length === 0}
		<p class="panel-note">{slots.length === 0 ? 'No filters yet. Add one, or pick software with its own set.' : 'No filters in use yet.'}</p>
	{:else}
		<ul class="row-list filter-rows">
			{#each rows as slot (slot)}
				{@const filter = filters[slot]}
				{@const pinned = studio.isLocked(slot)}
				<li class:selected={studio.selectedSlot === slot} class:idle={isIdle(filter)} class:pinned>
					<button
						class="row-hit"
						onclick={() => pick(slot)}
						aria-pressed={studio.selectedSlot === slot}
						aria-label="Filter {slot + 1}, {TYPE_LABELS[filter.type]}, {frequencyText(filter.frequency)} Hz, {gainText(filter.gain)} dB, Q {qText(filter.q)}"
					></button>
					<span class="number" class:pinned>{slot + 1}</span>
					<span class="type"><FilterTypeIcon type={filter.type} /></span>
					<span class="value">{frequencyText(filter.frequency)}<span class="unit">Hz</span></span>
					<span class="value">{gainText(filter.gain)}<span class="unit">dB</span></span>
					<span class="value q"><span class="unit">Q</span>{qText(filter.q)}</span>
					<button
						class="row-button"
						aria-pressed={pinned}
						onclick={() => studio.togglePin(slot)}
						aria-label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}"
						title={pinned ? 'Pinned. The others fit around it. Click to let the solver move it.' : 'Pin it here and fit the others around it'}
					>
						<Icon name="pin" size={12} />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="button-row">
		<button onclick={() => setup.addFilter()} disabled={!setup.profile} title="Add a peak by hand. It's pinned, so drag it where you want it.">Add</button>
		<button bind:this={tableButton} onclick={() => (showTable = !showTable)} aria-expanded={showTable} disabled={!setup.profile}>Table</button>
		<button bind:this={importButton} onclick={() => (showImport = !showImport)} aria-expanded={showImport}>Import</button>
	</div>
	<div class="button-row">
		<button onclick={() => studio.solveFromScratch()} disabled={!studio.request} title="Search again from scratch with a new seed, with any pins held. Each press can give a different EQ.">Re-solve</button>
		<button onclick={() => studio.unlockAll()} disabled={studio.locks.length === 0} title="Let the solver move every filter again">Unpin all</button>
	</div>
</Section>

<FilterTablePanel {studio} {setup} anchor={tableButton} bind:open={showTable} />
<ImportPresetPanel {studio} anchor={importButton} bind:open={showImport} />

<style>
	.filter-rows {
		--row-columns: auto 15px minmax(0, 1.1fr) minmax(0, 1fr) minmax(0, 1fr) auto;
		row-gap: 4px;
	}
	.filter-rows > li {
		column-gap: 6px;
	}
	.idle {
		color: var(--faint);
	}
	/* A pinned filter's row is faintly the pin color, unless it's picked. */
	.filter-rows > li.pinned:not(.selected) {
		border-color: color-mix(in srgb, var(--locked) 28%, var(--line));
		background: color-mix(in srgb, var(--locked) 7%, var(--field));
	}
	.filter-rows > li.pinned:not(.selected):hover {
		background: color-mix(in srgb, var(--locked) 11%, var(--field));
	}
	.filter-rows .row-button[aria-pressed='true'] {
		color: var(--locked);
	}
	/* A pinned filter's number takes the pin color, like its dot on the graph. */
	.number {
		width: 18px;
		color: var(--faint);
		font-variant-numeric: tabular-nums;
	}
	.number.pinned {
		color: var(--locked);
	}
	.type {
		display: grid;
		color: var(--muted);
	}
	.value {
		display: flex;
		white-space: nowrap;
		justify-content: flex-end;
		align-items: baseline;
		gap: 3px;
		font-variant-numeric: tabular-nums;
	}
	.q {
		color: var(--muted);
	}
	.unit {
		color: var(--faint);
		font-size: var(--text-small);
	}
</style>
