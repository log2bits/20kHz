<script lang="ts">
	// How well the EQ fits, before and after, and the numbers to set it up with. The panel puts
	// its export and import under them.
	import type { Snippet } from 'svelte';
	import { decibelText } from '../../lib/numberText';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';

	let { studio, actions }: { studio: Studio; actions?: Snippet } = $props();

	const PICK_FIRST: Record<DeviceMode, string> = { headphones: 'Pick a headphone to see the EQ.', iem: 'Pick an in-ear to see the EQ.', raw: 'Pick a curve to see the EQ.' };

	const report = $derived(studio.report);
	const solving = $derived(studio.status === 'solving' || studio.status === 'dragging');
	const stage = $derived(studio.shown && solving ? STAGE_LABELS[studio.shown.stage] : null);
	const rows = $derived.by(() => {
		if (!report) return [];
		const list = [{ label: 'Error SD', title: 'How far the curve the EQ fits sits from the target, before the EQ and after, as a standard deviation', value: `${report.before_stats.error_sd_db.toFixed(2)} to ${report.after_stats.error_sd_db.toFixed(2)} dB` }];
		if (studio.inputs.profile?.preamp) list.push({ label: 'Preamp', title: "What to set the software's preamp to", value: decibelText(report.preamp) });
		list.push(
			{ label: 'Biggest boost', title: 'The highest point of the EQ, before the preamp', value: decibelText(report.max_eq_db) },
			{ label: 'Volume change', title: "The EQ's average change in loudness with the preamp, weighted the way hearing spreads over frequency", value: decibelText(report.volume_change_db) },
		);
		if (studio.timing) list.push({ label: 'Solve time', title: `${studio.timing.steps} steps`, value: `${Math.round(studio.timing.totalMs)} ms` });
		return list;
	});
</script>

<section>
	<h3>Result{#if stage}<span class="stage">{stage}</span>{/if}</h3>
	{#if studio.status === 'error'}
		<p class="error">{studio.message}</p>
	{:else if report}
		<div class="numbers-table">
			{#each rows as row (row.label)}
				<span class="label" title={row.title}>{row.label}</span>
				<span class="value numbers">{row.value}</span>
			{/each}
		</div>
	{:else}
		<p class="note">{studio.inputs.measurement ? studio.message : PICK_FIRST[deviceMode.current]}</p>
	{/if}
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</section>

<style>
	.stage {
		margin-left: 8px;
		color: var(--text-quiet);
		font-weight: 400;
		font-size: var(--size-small);
	}
	.numbers-table {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 6px 16px;
	}
	.label {
		color: var(--text-quiet);
	}
	.value {
		text-align: right;
		white-space: nowrap;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 12px;
	}
	.note,
	.error {
		margin: 0;
		color: var(--text-quiet);
		line-height: 1.4;
	}
	.error {
		color: var(--warning-text);
	}
</style>
