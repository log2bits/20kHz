<script lang="ts">
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import type { Filter } from '../lib/types';

	let { studio }: { studio: Studio } = $props();

	const TYPE_LABELS: Record<Filter['type'], string> = {
		peak: 'Peak',
		low_shelf: 'Low shelf',
		high_shelf: 'High shelf',
		low_pass: 'Low pass',
		high_pass: 'High pass',
	};
	/** Knockouts below this rms z change are shown as a dash. */
	const NEGLIGIBLE_KNOCKOUT = 0.005;

	const filters = $derived(studio.shown?.filters ?? []);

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
		studio.setFilter(slot, { frequency: current.frequency, gain: current.gain, q: current.q, [field]: value });
	}
</script>

<div class="table-wrap">
	<table class="mono">
		<thead>
			<tr>
				<th>#</th>
				<th class="type">Type</th>
				<th>Hz</th>
				<th>dB</th>
				<th>Q</th>
				<th title="How much the rms error grows with this filter off">Knockout</th>
				<th><span class="sr-only">Lock</span></th>
			</tr>
		</thead>
		<tbody>
			{#each filters as filter, slot (slot)}
				{@const locked = studio.isLocked(slot)}
				{@const knock = knockout(filter)}
				<tr class:selected={studio.selectedSlot === slot} class:idle={isIdle(filter)}>
					<td>{slot + 1}</td>
					<td class="type">{TYPE_LABELS[filter.type]}</td>
					<td><input value={filter.frequency.toFixed(0)} inputmode="decimal" onchange={(e) => edit(slot, 'frequency', e.currentTarget.value)} aria-label="Filter {slot + 1} frequency" /></td>
					<td><input value={(Math.round(filter.gain * 10) / 10 || 0).toFixed(1)} inputmode="decimal" onchange={(e) => edit(slot, 'gain', e.currentTarget.value)} aria-label="Filter {slot + 1} gain" /></td>
					<td><input value={filter.q.toFixed(2)} inputmode="decimal" onchange={(e) => edit(slot, 'q', e.currentTarget.value)} aria-label="Filter {slot + 1} Q" /></td>
					<td class="knockout">{knock === null || knock < NEGLIGIBLE_KNOCKOUT ? '-' : `+${knock.toFixed(2)}`}</td>
					<td>
						<button
							class="lock"
							class:on={locked}
							onclick={() => (locked ? studio.unlock(slot) : studio.setFilter(slot, filter))}
							title={locked ? 'Locked. Click to let the solver move it.' : 'Lock where it is'}
						>
							{locked ? 'Locked' : 'Lock'}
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
		<button onclick={() => studio.solveFromScratch()} title="Search again with the locks held. Other filters may move a lot.">Re-solve around locks</button>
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
		.type {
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
