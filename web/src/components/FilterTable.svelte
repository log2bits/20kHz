<script lang="ts">
	import SlotLimits from './SlotLimits.svelte';
	import { FREQUENCY_RANGE, regionColor } from '../lib/plot';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Filter, LockKind, SlotType } from '../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const TYPE_LABELS: Record<Filter['type'], string> = {
		peak: 'Peak',
		low_shelf: 'Low shelf',
		high_shelf: 'High shelf',
		low_pass: 'Low pass',
		high_pass: 'High pass',
	};
	const LOCK_LABELS: Record<LockKind, string> = { pin: 'Pinned', tweak: 'Tweak' };
	const LOCK_HELP: Record<LockKind, string> = {
		pin: 'Pinned. The others fit around it. Click to let the solver move it.',
		tweak: 'A tweak on top of the fit. The others ignore its effect. Click to let the solver move it.',
	};
	/** Knockouts below this rms z change are shown as a dash. */
	const NEGLIGIBLE_KNOCKOUT = 0.005;
	const COLUMN_COUNT = 9;
	/** The dB meters stretch to the biggest gain in the table, but never past this zoom. */
	const MIN_GAIN_SCALE_DB = 6;
	/** The Q meter runs on a log scale over this range. */
	const Q_METER_RANGE: [number, number] = [0.1, 10];

	/** Where `value` sits between `low` and `high` on a log scale, from 0 to 1. */
	function logPosition(value: number, [low, high]: [number, number]): number {
		return Math.min(1, Math.max(0, Math.log(value / low) / Math.log(high / low)));
	}

	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	const gainScale = $derived(Math.max(MIN_GAIN_SCALE_DB, ...filters.map((filter) => Math.abs(filter.gain))));
	let openLimits = $state<number | null>(null);
	let tbody = $state<HTMLTableSectionElement | null>(null);
	/** A row being dragged by its grip, and the position it would land in. */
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
		studio.setFilter(slot, { frequency: current.frequency, gain: current.gain, q: current.q, [field]: value }, 'tweak');
	}

	function grab(index: number, event: PointerEvent & { currentTarget: HTMLElement }) {
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		moving = { from: index, to: index };
	}

	/** The landing position is how many other rows sit above the pointer. */
	function dragRow(event: PointerEvent) {
		if (!moving || !tbody) return;
		const from = moving.from;
		const rows = [...tbody.querySelectorAll<HTMLElement>('tr.filter')];
		const above = rows.filter((row, index) => {
			if (index === from) return false;
			const box = row.getBoundingClientRect();
			return box.top + box.height / 2 < event.clientY;
		});
		moving = { from, to: above.length };
	}

	function dropRow() {
		if (moving) setup.moveFilter(moving.from, moving.to);
		moving = null;
		openLimits = null;
	}

	/** Where the drop line goes: above row `to` once the dragged row is taken out. */
	function dropLine(index: number): 'above' | 'below' | null {
		if (!moving || moving.from === moving.to) return null;
		const others = slots.map((_, slot) => slot).filter((slot) => slot !== moving!.from);
		if (moving.to < others.length) return others[moving.to] === index ? 'above' : null;
		return others[others.length - 1] === index ? 'below' : null;
	}

	function remove(index: number) {
		openLimits = null;
		setup.removeFilter(index);
	}
</script>

<div class="table-wrap">
	<table class="mono">
		<thead>
			<tr>
				<th><span class="sr-only">Move</span></th>
				<th>#</th>
				<th class="type" class:editable={typeChoices.length > 0}>Type</th>
				<th>Hz</th>
				<th>dB</th>
				<th>Q</th>
				<th class="knockout" title="How much the rms error grows with this filter off">Knockout</th>
				<th><span class="sr-only">Pin or tweak</span></th>
				<th><span class="sr-only">Limits and remove</span></th>
			</tr>
		</thead>
		<tbody bind:this={tbody}>
			{#each slots as slotLimits, slot (slot)}
				{@const filter = filters[slot] as Filter | undefined}
				{@const kind = studio.lockKind(slot)}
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
					<td><span class="number" style:background={filter ? regionColor(filter.frequency) : 'var(--border)'}>{slot + 1}</span></td>
					<td class="type" class:editable={typeChoices.length > 0}>
						{#if typeChoices.length > 0 && filter}
							<select value={filter.type} onchange={(e) => studio.setSlotType(slot, e.currentTarget.value as SlotType)} aria-label="Filter {slot + 1} type">
								{#each typeChoices as choice (choice)}
									<option value={choice}>{TYPE_LABELS[choice]}</option>
								{/each}
							</select>
						{:else}
							{TYPE_LABELS[slotLimits.type]}
						{/if}
					</td>
					{#if filter}
						{@const gainShare = (50 * Math.min(Math.abs(filter.gain), gainScale)) / gainScale}
						<td class="value">
							<input value={filter.frequency.toFixed(0)} inputmode="decimal" onchange={(e) => edit(slot, 'frequency', e.currentTarget.value)} aria-label="Filter {slot + 1} frequency" />
							<span class="meter" aria-hidden="true">
								<span class="dot" style:left="{100 * logPosition(filter.frequency, FREQUENCY_RANGE)}%" style:background={regionColor(filter.frequency)}></span>
							</span>
						</td>
						<td class="value">
							<input value={(Math.round(filter.gain * 10) / 10 || 0).toFixed(1)} inputmode="decimal" onchange={(e) => edit(slot, 'gain', e.currentTarget.value)} aria-label="Filter {slot + 1} gain" />
							<span class="meter centered" aria-hidden="true">
								<span
									class="bar"
									style:left="{filter.gain >= 0 ? 50 : 50 - gainShare}%"
									style:width="{gainShare}%"
									style:background={filter.gain >= 0 ? 'var(--boost)' : 'var(--cut)'}
								></span>
							</span>
						</td>
						<td class="value">
							<input value={filter.q.toFixed(2)} inputmode="decimal" onchange={(e) => edit(slot, 'q', e.currentTarget.value)} aria-label="Filter {slot + 1} Q" />
							<span class="meter" aria-hidden="true">
								<span class="bar" style:left="0" style:width="{100 * logPosition(filter.q, Q_METER_RANGE)}%" style:background="var(--q)"></span>
							</span>
						</td>
						<td class="knockout">{knock === null || knock < NEGLIGIBLE_KNOCKOUT ? '-' : `+${knock.toFixed(2)}`}</td>
						<td>
							<button
								class="small lock"
								class:on={kind !== null}
								onclick={() => (kind ? studio.unlock(slot) : studio.setFilter(slot, filter, 'pin'))}
								title={kind ? LOCK_HELP[kind] : 'Pin it here and fit the others around it'}
							>
								{kind ? LOCK_LABELS[kind] : 'Pin'}
							</button>
						</td>
					{:else}
						<td class="empty" colspan="5">-</td>
					{/if}
					<td class="row-actions">
						<button class="small" class:on-limits={openLimits === slot} aria-expanded={openLimits === slot} onclick={() => (openLimits = openLimits === slot ? null : slot)}>Limits</button>
						<button class="small remove" aria-label="Remove filter {slot + 1}" title="Remove this filter" disabled={slots.length <= 1} onclick={() => remove(slot)}>x</button>
					</td>
				</tr>
				{#if openLimits === slot}
					<tr class="limits-row">
						<td colspan={COLUMN_COUNT}>
							<SlotLimits slot={slotLimits} onchange={(next) => setup.editSlot(slot, next)} />
							<button class="small every" onclick={() => setup.setEverySlot(slotLimits)}>Use these limits for every filter</button>
						</td>
					</tr>
				{/if}
			{/each}
		</tbody>
	</table>
</div>
<div class="table-actions">
	<button onclick={() => setup.addFilter()} disabled={!setup.profile}>Add a filter</button>
	{#if studio.locks.length > 0 && studio.request}
		<button onclick={() => studio.unlockAll()}>Unlock all and re-solve</button>
		<button onclick={() => studio.solveFromScratch()} title="Search again with pins and tweaks held. Other filters may move a lot.">Re-solve from scratch</button>
	{/if}
</div>

<style>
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
	tr.idle .number,
	tr.idle .meter {
		opacity: 0.45;
	}
	.number {
		display: inline-block;
		min-width: 1.7em;
		padding: 1px 4px;
		border-radius: 4px;
		text-align: center;
		color: var(--on-accent);
		font-weight: 600;
	}
	.value {
		padding-bottom: 5px;
	}
	/* A thin track under each number: where the filter sits, how big and how narrow. */
	.meter {
		position: relative;
		display: block;
		width: calc(5.2em - 8px);
		height: 4px;
		margin: 1px 4px 0;
		border-radius: 2px;
		background: var(--grid);
	}
	.meter.centered {
		background: linear-gradient(var(--border), var(--border)) 50% 0 / 1px 100% no-repeat, var(--grid);
	}
	.meter .bar {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 2px;
	}
	.meter .dot {
		position: absolute;
		top: -2px;
		width: 8px;
		height: 8px;
		margin-left: -4px;
		border-radius: 50%;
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
	.row-actions {
		white-space: nowrap;
		text-align: right;
	}
	.row-actions button + button {
		margin-left: 4px;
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
	.limits-row td {
		background: var(--raised);
		padding: 8px 10px 10px;
		font-family: var(--font-sans);
	}
	.limits-row :global(.limits) {
		max-width: 560px;
	}
	.every {
		margin-top: 6px;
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
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (max-width: 480px) {
		.type:not(.editable),
		.knockout {
			display: none;
		}
		input {
			width: 4.3em;
		}
		.meter {
			width: calc(4.3em - 8px);
		}
		td,
		th {
			padding: 2px 2px;
		}
	}
</style>
