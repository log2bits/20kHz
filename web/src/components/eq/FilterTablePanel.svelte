<script lang="ts">
	// Every filter with all its settings: order, type, knobs, how much it matters, pin, limits
	// and remove. One filter's limits open in their own panel beside this one.
	import Panel from '../../ui/Panel.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import SelectField from '../../ui/SelectField.svelte';
	import FilterKnobs from '../FilterKnobs.svelte';
	import FilterLimitsPanel from './FilterLimitsPanel.svelte';
	import { TYPE_LABELS } from '../../lib/filterKnobs';
	import type { Setup } from '../../lib/setup.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import type { Filter, SlotType } from '../../lib/types';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	/** Knockouts below this rms z change are shown as a dash. */
	const NEGLIGIBLE_KNOCKOUT = 0.005;
	const PIN_TITLE = { pinned: 'Pinned. The others fit around it. Click to let the solver move it.', loose: 'Pin it here and fit the others around it' };

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const typeChoices = $derived((studio.inputs.profile?.type_choices ?? []).map((choice) => ({ value: choice, label: TYPE_LABELS[choice] })));
	/** Every slot, minus filters the solver left unused. */
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => !filters[slot] || !studio.isSpare(slot, filters[slot])));
	const cutsOnlyNote = $derived(
		studio.cutsOnly
			? 'No preamp and the volume is set to avoid clipping, so gains stay at 0 dB or below. Pick another volume setting under Edit constraints to allow boosts.'
			: '',
	);

	let limitsSlot = $state<number | null>(null);
	let limitsAnchor = $state<HTMLElement | null>(null);
	let body = $state<HTMLElement | null>(null);
	/** A row being dragged by its grip (a slot), and the row position it would land in. */
	let moving = $state<{ from: number; to: number } | null>(null);

	/** The report lists filters by frequency for some profiles, so match them up by value. */
	function knockout(filter: Filter): string {
		const match = studio.report?.filters.find((entry) => Math.abs(entry.filter.frequency - filter.frequency) < 0.01 && Math.abs(entry.filter.gain - filter.gain) < 0.001);
		const rise = match?.knockout_rms_z ?? null;
		return rise === null || rise < NEGLIGIBLE_KNOCKOUT ? '-' : `+${rise.toFixed(2)}`;
	}

	function openLimits(slot: number, button: HTMLElement) {
		limitsAnchor = button;
		limitsSlot = limitsSlot === slot ? null : slot;
	}

	function remove(slot: number) {
		limitsSlot = null;
		setup.removeFilter(slot);
	}

	function grab(slot: number, event: PointerEvent & { currentTarget: HTMLElement }) {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		moving = { from: slot, to: rows.indexOf(slot) };
	}

	/** The landing position is how many other rows sit above the pointer. */
	function dragRow(event: PointerEvent) {
		if (!moving || !body) return;
		const from = moving.from;
		const rowElements = [...body.querySelectorAll<HTMLElement>('.filter-row')];
		const above = rowElements.filter((row, index) => {
			if (rows[index] === from) return false;
			const box = row.getBoundingClientRect();
			return box.top + box.height / 2 < event.clientY;
		});
		moving = { from, to: above.length };
	}

	/** Drops the row before the listed row it landed on, or after the last one. Unlisted slots
	 *  sit at the end and stay there. */
	function dropRow() {
		if (moving) {
			const from = moving.from;
			const others = rows.filter((slot) => slot !== from);
			const allOthers = slots.map((_, slot) => slot).filter((slot) => slot !== from);
			const to = moving.to < others.length ? allOthers.indexOf(others[moving.to]) : allOthers.indexOf(others[others.length - 1]) + 1;
			if (to >= 0 && to !== from) setup.moveFilter(from, to);
		}
		moving = null;
		limitsSlot = null;
	}

	/** Where the drop line goes: above row `to` once the dragged row is taken out. */
	function dropLine(slot: number): 'above' | 'below' | null {
		if (!moving || rows.indexOf(moving.from) === moving.to) return null;
		const from = moving.from;
		const others = rows.filter((row) => row !== from);
		if (moving.to < others.length) return others[moving.to] === slot ? 'above' : null;
		return others[others.length - 1] === slot ? 'below' : null;
	}
</script>

<Panel floating title="Filters" help="filters" count="{rows.length} of {slots.length}" bind:open {anchor} placeKey="filter-table" width={640}>
	{#if rows.length === 0}
		<p class="panel-note">{slots.length === 0 ? 'No filters yet. Add one, or raise Total filters under Edit constraints.' : 'No filters in use yet.'}</p>
	{:else}
		<div class="table" bind:this={body}>
			<span></span>
			<span class="caps heading start">#</span>
			<span class="caps heading start">Type</span>
			<span class="caps heading">Freq Hz</span>
			<span class="caps heading" title={cutsOnlyNote}>Gain dB</span>
			<span class="caps heading">Q</span>
			<span class="caps heading" title="How much the rms error grows with this filter off">Knock</span>
			<span></span><span></span><span></span>
			{#each rows as slot (slot)}
				{@const filter = filters[slot] as Filter | undefined}
				{@const limits = slots[slot]}
				{@const pinned = studio.isLocked(slot)}
				{@const line = dropLine(slot)}
				<div
					class="filter-row"
					class:selected={studio.selectedSlot === slot}
					class:idle={!filter || isIdle(filter)}
					class:pinned
					class:moving={moving?.from === slot}
					class:drop-above={line === 'above'}
					class:drop-below={line === 'below'}
				>
					<button class="grip" aria-label="Move filter {slot + 1}" title="Drag to reorder" onpointerdown={(event) => grab(slot, event)} onpointermove={dragRow} onpointerup={dropRow} onpointercancel={() => (moving = null)}></button>
					<button class="number keep-case" onclick={() => (studio.selectedSlot = studio.selectedSlot === slot ? null : slot)} aria-pressed={studio.selectedSlot === slot} aria-label="Pick filter {slot + 1}">{slot + 1}</button>
					{#if typeChoices.length > 0 && filter}
						<SelectField value={filter.type} choices={typeChoices} ariaLabel="Filter {slot + 1} type" onchange={(type) => studio.setSlotType(slot, type as SlotType)} />
					{:else}
						<span class="type">{TYPE_LABELS[limits.type]}</span>
					{/if}
					{#if filter}
						<FilterKnobs {studio} {slot} {filter} {limits} showLabels={false} />
						<span class="knockout">{knockout(filter)}</span>
					{:else}
						<span class="missing">-</span>
					{/if}
					<span class="pin">
						<IconButton icon="pin" label="{pinned ? 'Unpin' : 'Pin'} filter {slot + 1}" title={pinned ? PIN_TITLE.pinned : PIN_TITLE.loose} pressed={pinned} disabled={!filter} onclick={() => studio.togglePin(slot)} />
					</span>
					<IconButton icon="sliders" label="Limits for filter {slot + 1}" pressed={limitsSlot === slot} onclick={(event) => openLimits(slot, event.currentTarget as HTMLElement)} />
					<IconButton icon="cross" label="Remove filter {slot + 1}" onclick={() => remove(slot)} />
				</div>
			{/each}
		</div>
		{#if cutsOnlyNote}<p class="panel-note">{cutsOnlyNote}</p>{/if}
	{/if}
	{#snippet actions()}
		<IconButton icon="plus" label="Add a filter" title="Add a peak by hand. It's pinned, so drag it where you want it." disabled={!setup.profile} onclick={() => setup.addFilter()} />
		<IconButton icon="unpin" label="Unpin all" disabled={studio.locks.length === 0} onclick={() => studio.unlockAll()} />
		<IconButton icon="refresh" label="Re-solve" title="Search again from scratch, with any pins held. Filters may move a lot." disabled={!studio.request} onclick={() => studio.solveFromScratch()} />
	{/snippet}
</Panel>

<FilterLimitsPanel {setup} slot={limitsSlot} anchor={limitsAnchor} bind:open={() => limitsSlot !== null, (isOpen) => !isOpen && (limitsSlot = null)} />

<style>
	.table {
		display: grid;
		grid-template-columns: 12px 28px 108px repeat(3, minmax(0, 1fr)) 44px repeat(3, var(--row));
		align-items: center;
		gap: var(--space-stack) var(--space-inline);
	}
	.heading {
		padding-right: var(--pad);
		color: var(--faint);
		text-align: right;
	}
	.heading.start {
		padding-left: var(--pad);
		text-align: left;
	}
	.filter-row {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		position: relative;
	}
	.filter-row.idle .number,
	.filter-row.idle .knockout {
		color: var(--faint);
	}
	/* A pinned filter's row is faintly the pin color, like in the EQ tab's list. The tint
	   reaches a little past the fields so it reads as one band, with a 1px border outside it.
	   The tint is solid so the border shadow under it only shows at its outer edge. */
	.filter-row.pinned {
		--pinned-tint: color-mix(in srgb, var(--locked) 9%, var(--background-b));
		border-radius: var(--r);
		background: var(--pinned-tint);
		box-shadow:
			0 0 0 3px var(--pinned-tint),
			0 0 0 4px color-mix(in srgb, var(--locked) 28%, transparent);
	}
	.filter-row.pinned .number:not([aria-pressed='true']) {
		color: var(--locked);
	}
	.pin {
		display: grid;
	}
	.pin :global(.icon-button[aria-pressed='true']) {
		color: var(--locked);
	}
	.filter-row.moving {
		opacity: 0.5;
	}
	/* Where a dragged row would land. */
	.drop-above::before,
	.drop-below::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		border-top: 2px solid var(--accent);
	}
	.drop-above::before {
		top: calc(var(--space-stack) / -2 - 1px);
	}
	.drop-below::after {
		bottom: calc(var(--space-stack) / -2 - 1px);
	}
	/* Six dots to drag the row by. */
	.grip {
		width: 12px;
		padding: 0;
		border: none;
		background: radial-gradient(circle, var(--faint) 1px, transparent 1.5px) 0 0 / 6px 6px;
		cursor: grab;
		touch-action: none;
	}
	.grip:hover:not(:disabled) {
		background-color: transparent;
	}
	.number {
		padding: 0;
		font-variant-numeric: tabular-nums;
	}
	.number[aria-pressed='true'] {
		border-color: var(--selected-border);
		background: var(--selected);
		color: var(--accent);
	}
	.type {
		padding-left: var(--pad);
		color: var(--muted);
	}
	.missing {
		grid-column: span 4;
		color: var(--faint);
		text-align: center;
	}
	.knockout {
		padding-right: var(--pad);
		color: var(--muted);
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
</style>
