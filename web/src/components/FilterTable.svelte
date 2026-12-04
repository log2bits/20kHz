<script lang="ts">
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import type { Filter, LockKind, SlotType } from '../lib/types';

	let { studio }: { studio: Studio } = $props();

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

	const filters = $derived(studio.shown?.filters ?? []);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);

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
</script>

<div class="table-wrap">
	<table class="mono">
		<thead>
			<tr>
				<th>#</th>
				<th class="type" class:editable={typeChoices.length > 0}>Type</th>
				<th>Hz</th>
				<th>dB</th>
				<th>Q</th>
				<th title="How much the rms error grows with this filter off">Knockout</th>
				<th><span class="sr-only">Pin or tweak</span></th>
			</tr>
		</thead>
		<tbody>
			{#each filters as filter, slot (slot)}
				{@const kind = studio.lockKind(slot)}
				{@const knock = knockout(filter)}
				<tr class:selected={studio.selectedSlot === slot} class:idle={isIdle(filter)}>
					<td>{slot + 1}</td>
					<td class="type" class:editable={typeChoices.length > 0}>
						{#if typeChoices.length > 0}
							<select value={filter.type} onchange={(e) => studio.setSlotType(slot, e.currentTarget.value as SlotType)} aria-label="Filter {slot + 1} type">
								{#each typeChoices as choice (choice)}
									<option value={choice}>{TYPE_LABELS[choice]}</option>
								{/each}
							</select>
						{:else}
							{TYPE_LABELS[filter.type]}
						{/if}
					</td>
					<td><input value={filter.frequency.toFixed(0)} inputmode="decimal" onchange={(e) => edit(slot, 'frequency', e.currentTarget.value)} aria-label="Filter {slot + 1} frequency" /></td>
					<td><input value={(Math.round(filter.gain * 10) / 10 || 0).toFixed(1)} inputmode="decimal" onchange={(e) => edit(slot, 'gain', e.currentTarget.value)} aria-label="Filter {slot + 1} gain" /></td>
					<td><input value={filter.q.toFixed(2)} inputmode="decimal" onchange={(e) => edit(slot, 'q', e.currentTarget.value)} aria-label="Filter {slot + 1} Q" /></td>
					<td class="knockout">{knock === null || knock < NEGLIGIBLE_KNOCKOUT ? '-' : `+${knock.toFixed(2)}`}</td>
					<td>
						<button
							class="lock"
							class:on={kind !== null}
							onclick={() => (kind ? studio.unlock(slot) : studio.setFilter(slot, filter, 'pin'))}
							title={kind ? LOCK_HELP[kind] : 'Pin it here and fit the others around it'}
						>
							{kind ? LOCK_LABELS[kind] : 'Pin'}
						</button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
{#if studio.locks.length > 0}
	<div class="lock-actions">
		<button onclick={() => studio.unlockAll()}>Unlock all and re-solve</button>
		<button onclick={() => studio.solveFromScratch()} title="Search again with pins and tweaks held. Other filters may move a lot.">Re-solve from scratch</button>
	</div>
{/if}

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
		background: #262624;
	}
	tr.idle td {
		color: var(--muted);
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
	.lock {
		font-size: 11px;
		padding: 1px 6px;
	}
	.lock.on {
		background: var(--series-2);
		border-color: var(--series-2);
		color: #1a1a19;
	}
	.knockout {
		color: var(--text-secondary);
	}
	.lock-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}
	.lock-actions button {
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
		.type:not(.editable) {
			display: none;
		}
		input {
			width: 4.3em;
		}
		td,
		th {
			padding: 2px 2px;
		}
	}
</style>
