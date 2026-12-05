<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import CrossIcon from './CrossIcon.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Knob from './Knob.svelte';
	import SlotLimits from './SlotLimits.svelte';
	import { FREQUENCY_RANGE } from '../lib/plot';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import { rangeMax, rangeMin } from '../lib/profileEdit';
	import type { Filter, Slot, SlotType, ValueRange } from '../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const TYPE_LABELS: Record<Filter['type'], string> = {
		peak: 'Peak',
		low_shelf: 'Low shelf',
		high_shelf: 'High shelf',
		low_pass: 'Low pass',
		high_pass: 'High pass',
	};
	/** Phones get two-letter type names so a row with a type menu still fits. */
	const SHORT_TYPE_LABELS: Record<Filter['type'], string> = { peak: 'PK', low_shelf: 'LS', high_shelf: 'HS', low_pass: 'LP', high_pass: 'HP' };
	const narrow = new MediaQuery('max-width: 480px');
	const typeLabels = $derived(narrow.current ? SHORT_TYPE_LABELS : TYPE_LABELS);
	/** Knockouts below this rms z change are shown as a dash. */
	const NEGLIGIBLE_KNOCKOUT = 0.005;
	/** A dB knob turns over the slot's gain range, but no wider than this, so small gains still show. */
	const MAX_GAIN_KNOB_DB = 12;
	/** The Q knob's arc runs on a log scale over this range. */
	const Q_KNOB_RANGE: [number, number] = [0.1, 10];

	type Field = 'frequency' | 'gain' | 'q';

	function limitsOf(range: ValueRange): [number, number] {
		return [rangeMin(range), rangeMax(range)];
	}

	function gainKnobRange(slot: Slot): [number, number] {
		const span = Math.min(MAX_GAIN_KNOB_DB, Math.max(Math.abs(rangeMin(slot.gain)), Math.abs(rangeMax(slot.gain))));
		return [-span, studio.cutsOnly ? 0 : span];
	}

	function gainLimits(slot: Slot): [number, number] {
		const [low, high] = limitsOf(slot.gain);
		return [low, studio.cutsOnly ? Math.min(high, 0) : high];
	}

	function isFixed(range: ValueRange): boolean {
		return rangeMin(range) === rangeMax(range);
	}

	/** A knob turned: the same path as dragging the filter's handle on the graph. */
	function turn(slot: number, field: Field, value: number, phase: 'start' | 'move' | 'end') {
		const next = { ...filters[slot], [field]: value };
		studio.drag(slot, phase, next.frequency, next.gain, next.q);
	}

	const cutsOnlyNote = $derived(
		studio.cutsOnly
			? studio.inputs.profile?.cuts_only
				? 'This device only cuts, so gains stay at 0 dB or below.'
				: 'No preamp and Volume is on Avoid clipping, so gains stay at 0 dB or below. Set Volume to Keep the volume the same to allow boosts.'
			: undefined,
	);
	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	/** The slots listed: all of them, minus filters the solver left unused. */
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => !filters[slot] || !studio.isSpare(slot, filters[slot])));
	const spareCount = $derived(slots.length - rows.length);
	let openLimits = $state<number | null>(null);
	const limitsPanelId = (slot: number) => `filter-limits-${slot}`;
	let tbody = $state<HTMLTableSectionElement | null>(null);
	/** A row being dragged by its grip (a slot), and the row position it would land in. */
	let moving = $state<{ from: number; to: number } | null>(null);

	/** The report lists filters by frequency for some profiles, so match them up by value. */
	function knockout(filter: Filter): number | null {
		const match = studio.report?.filters.find(
			(entry) => Math.abs(entry.filter.frequency - filter.frequency) < 0.01 && Math.abs(entry.filter.gain - filter.gain) < 0.001,
		);
		return match ? match.knockout_rms_z : null;
	}

	function edit(slot: number, field: 'frequency' | 'gain' | 'q', text: string) {
		const value = Number(text);
		if (!Number.isFinite(value) || (field !== 'gain' && value <= 0)) return;
		const current = filters[slot];
		const allowed = field === 'gain' && studio.cutsOnly ? Math.min(value, 0) : value;
		studio.setFilter(slot, { frequency: current.frequency, gain: current.gain, q: current.q, [field]: allowed });
	}

	function grab(slot: number, event: PointerEvent & { currentTarget: HTMLElement }) {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		moving = { from: slot, to: rows.indexOf(slot) };
	}

	/** The landing position is how many other rows sit above the pointer. */
	function dragRow(event: PointerEvent) {
		if (!moving || !tbody) return;
		const from = moving.from;
		const rowElements = [...tbody.querySelectorAll<HTMLElement>('tr.filter')];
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
			const others = rows.filter((slot) => slot !== moving!.from);
			const allOthers = slots.map((_, slot) => slot).filter((slot) => slot !== moving!.from);
			const to = moving.to < others.length ? allOthers.indexOf(others[moving.to]) : allOthers.indexOf(others[others.length - 1]) + 1;
			if (to >= 0 && to !== moving.from) setup.moveFilter(moving.from, to);
		}
		moving = null;
		openLimits = null;
	}

	/** Where the drop line goes: above row `to` once the dragged row is taken out. */
	function dropLine(slot: number): 'above' | 'below' | null {
		if (!moving || rows.indexOf(moving.from) === moving.to) return null;
		const others = rows.filter((row) => row !== moving!.from);
		if (moving.to < others.length) return others[moving.to] === slot ? 'above' : null;
		return others[others.length - 1] === slot ? 'below' : null;
	}

	function remove(index: number) {
		openLimits = null;
		setup.removeFilter(index);
	}
</script>

<div class="table-wrap">
	{#if rows.length === 0}
		<p class="empty">
			{slots.length === 0 ? 'No filters yet. Raise the most filters, add one by hand, or pick a device or app with its own set.' : 'The EQ has no filters in use yet.'}
		</p>
	{:else}
		<table class="mono">
			<thead>
				<tr>
					<th><span class="sr-only">Move</span></th>
					<th>#</th>
					<th class="type" class:editable={typeChoices.length > 0}>Type</th>
					<th>Hz</th>
					<th title={cutsOnlyNote}>dB</th>
					<th>Q</th>
					<th class="knockout" title="How much the rms error grows with this filter off">Knockout</th>
					<th><span class="sr-only">Pin</span></th>
					<th><span class="sr-only">Limits and remove</span></th>
				</tr>
			</thead>
			<tbody bind:this={tbody}>
				{#each rows as slot (slot)}
					{@const slotLimits = slots[slot]}
					{@const filter = filters[slot] as Filter | undefined}
					{@const pinned = studio.isLocked(slot)}
					{@const knock = filter ? knockout(filter) : null}
					{@const line = dropLine(slot)}
					<tr
						class="filter"
						class:selected={studio.selectedSlot === slot}
						class:idle={filter && isIdle(filter)}
						class:moving={moving?.from === slot}
						class:drop-above={line === 'above'}
						class:drop-below={line === 'below'}
					>
						<td class="grip-cell">
							<button class="grip" aria-label="Move filter {slot + 1}" title="Drag to reorder" onpointerdown={(event) => grab(slot, event)} onpointermove={dragRow} onpointerup={dropRow} onpointercancel={() => (moving = null)}></button>
						</td>
						<td><span class="number" class:unused={!filter || isIdle(filter)}>{slot + 1}</span></td>
						<td class="type" class:editable={typeChoices.length > 0}>
							{#if typeChoices.length > 0 && filter}
								<select value={filter.type} onchange={(e) => studio.setSlotType(slot, e.currentTarget.value as SlotType)} aria-label="Filter {slot + 1} type">
									{#each typeChoices as choice (choice)}
										<option value={choice}>{typeLabels[choice]}</option>
									{/each}
								</select>
							{:else}
								{TYPE_LABELS[slotLimits.type]}
							{/if}
						</td>
						{#if filter}
							<td class="value">
								<Knob
									label="Turn filter {slot + 1} frequency"
									value={filter.frequency}
									range={FREQUENCY_RANGE}
									limits={limitsOf(slotLimits.fc)}
									log
									disabled={isFixed(slotLimits.fc)}
									onturn={(value, phase) => turn(slot, 'frequency', value, phase)}
								/>
								<input value={filter.frequency.toFixed(0)} inputmode="decimal" onchange={(e) => edit(slot, 'frequency', e.currentTarget.value)} aria-label="Filter {slot + 1} frequency" />
							</td>
							<td class="value" title={cutsOnlyNote}>
								<Knob
									label="Turn filter {slot + 1} gain"
									value={filter.gain}
									range={gainKnobRange(slotLimits)}
									limits={gainLimits(slotLimits)}
									bipolar
									resetTo={0}
									disabled={isFixed(slotLimits.gain)}
									onturn={(value, phase) => turn(slot, 'gain', value, phase)}
								/>
								<input value={(Math.round(filter.gain * 10) / 10 || 0).toFixed(1)} inputmode="decimal" onchange={(e) => edit(slot, 'gain', e.currentTarget.value)} aria-label="Filter {slot + 1} gain" />
							</td>
							<td class="value">
								<Knob
									label="Turn filter {slot + 1} Q"
									value={filter.q}
									range={Q_KNOB_RANGE}
									limits={limitsOf(slotLimits.q)}
									log
									disabled={isFixed(slotLimits.q)}
									onturn={(value, phase) => turn(slot, 'q', value, phase)}
								/>
								<input value={filter.q.toFixed(2)} inputmode="decimal" onchange={(e) => edit(slot, 'q', e.currentTarget.value)} aria-label="Filter {slot + 1} Q" />
							</td>
							<td class="knockout">{knock === null || knock < NEGLIGIBLE_KNOCKOUT ? '-' : `+${knock.toFixed(2)}`}</td>
							<td>
								<button
									class="small lock"
									class:on={pinned}
									onclick={() => (pinned ? studio.unlock(slot) : studio.pin(slot))}
									title={pinned ? 'Pinned. The others fit around it. Click to let the solver move it.' : 'Pin it here and fit the others around it'}
								>
									{pinned ? 'Pinned' : 'Pin'}
								</button>
							</td>
						{:else}
							<td class="empty" colspan="5">-</td>
						{/if}
						<td class="row-actions">
							<button class="small" class:on-limits={openLimits === slot} aria-expanded={openLimits === slot} aria-label="Limits for filter {slot + 1}" popovertarget={limitsPanelId(slot)}><span class="wide-label">Limits</span><span class="narrow-label" aria-hidden="true">...</span></button>
							<button class="small remove" aria-label="Remove filter {slot + 1}" title="Remove this filter" onclick={() => remove(slot)}><CrossIcon /></button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
	{#each slots as slotLimits, slot (slot)}
		<FloatingPanel
			id={limitsPanelId(slot)}
			title="Filter {slot + 1} limits"
			width={520}
			bind:open={() => openLimits === slot, (isOpen) => (openLimits = isOpen ? slot : openLimits === slot ? null : openLimits)}
		>
			<SlotLimits limits={slotLimits} onchange={(next) => setup.editSlot(slot, next)} />
			<button class="small every" onclick={() => setup.setEverySlot(slotLimits)}>Use these limits for every filter</button>
		</FloatingPanel>
	{/each}
</div>
<div class="table-actions">
	<button onclick={() => setup.addFilter()} disabled={!setup.profile} title="Add a peak by hand. It's pinned, so drag it where you want it.">Add a filter</button>
	{#if spareCount > 0}
		<span class="spare">{rows.length} of up to {slots.length} filters in use</span>
	{/if}
	{#if studio.request}
		{#if studio.locks.length > 0}<button onclick={() => studio.unlockAll()}>Unlock all and re-solve</button>{/if}
		<button onclick={() => studio.solveFromScratch()} title="Search again from scratch, with any pins held. Filters may move a lot.">Re-solve</button>
	{/if}
</div>

<style>
	.empty {
		margin: 8px 0;
		color: var(--muted);
		font-size: 13px;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		font-size: 12.5px;
	}
	th {
		text-align: left;
		color: var(--muted);
		font-weight: 600;
		padding: 4px;
		border-bottom: 1px solid var(--grid);
	}
	td {
		padding: 2px 4px;
		border-bottom: 1px solid var(--grid);
	}
	tr.selected td {
		background: var(--selected);
	}
	tr.idle td {
		color: var(--muted);
	}
	/* Filled while in use, an outline when the filter sits at 0 dB. */
	.number {
		display: inline-block;
		min-width: 1.7em;
		padding: 0 4px;
		border: 1.5px solid var(--text-secondary);
		border-radius: 4px;
		text-align: center;
		background: var(--text-secondary);
		color: var(--on-accent);
		font-weight: 600;
	}
	.number.unused {
		background: transparent;
		color: var(--text-secondary);
	}
	.value {
		white-space: nowrap;
	}
	.value :global(.knob) {
		vertical-align: middle;
		margin-right: 2px;
	}
	select {
		font: inherit;
		padding: 1px 2px;
	}
	input {
		width: 5.2em;
		padding: 2px 4px;
		font: inherit;
		background: transparent;
		border-color: transparent;
	}
	input:hover,
	input:focus {
		border-color: var(--border);
	}
	.small {
		font-size: 11px;
		padding: 1px 6px;
	}
	.remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		vertical-align: middle;
	}
	.row-actions {
		white-space: nowrap;
		text-align: right;
	}
	.row-actions button + button {
		margin-left: 4px;
	}
	.narrow-label {
		display: none;
	}
	.on-limits {
		border-color: var(--after);
	}
	.remove:hover:not(:disabled) {
		border-color: var(--danger);
		color: var(--danger);
	}
	.grip-cell {
		width: 14px;
		padding: 0;
	}
	/* Two columns of dots. */
	.grip {
		display: block;
		width: 12px;
		height: 18px;
		padding: 0;
		border: none;
		background: radial-gradient(circle, var(--muted) 1.2px, transparent 1.6px) 0 0 / 6px 6px;
		cursor: grab;
		touch-action: none;
	}
	tr.moving td {
		opacity: 0.5;
	}
	tr.drop-above td {
		box-shadow: inset 0 2px 0 var(--after);
	}
	tr.drop-below td {
		box-shadow: inset 0 -2px 0 var(--after);
	}
	.every {
		margin-top: 10px;
	}
	.empty {
		color: var(--muted);
	}
	.lock.on {
		background: var(--locked);
		border-color: var(--locked);
		color: var(--on-accent);
	}
	.knockout {
		color: var(--text-secondary);
	}
	.table-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}
	.table-actions button {
		font-size: 12px;
	}
	.spare {
		align-self: center;
		font-size: 12px;
		color: var(--muted);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (max-width: 480px) {
		table {
			font-size: 11.5px;
		}
		.type:not(.editable),
		.knockout {
			display: none;
		}
		input {
			width: 3.3em;
			padding: 2px 1px;
		}
		.number {
			min-width: 1.5em;
			padding: 0 2px;
		}
		.value :global(.knob) {
			width: 18px;
			height: 18px;
			margin-right: 0;
		}
		select {
			padding: 1px 0;
		}
		.small {
			padding: 1px 4px;
		}
		.row-actions button + button {
			margin-left: 2px;
		}
		.wide-label {
			display: none;
		}
		.narrow-label {
			display: inline;
		}
		td,
		th {
			padding: 2px 1px;
		}
	}
</style>
