<script lang="ts">
	// How well the EQ fits, before and after, and the numbers to set it up with.
	import { decibelText } from '../../lib/numberText';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';

	let { studio }: { studio: Studio } = $props();

	const report = $derived(studio.report);
	const solving = $derived(studio.status === 'solving' || studio.status === 'dragging');
	const stage = $derived(studio.shown && solving ? STAGE_LABELS[studio.shown.stage] : null);
	const compared = $derived(
		report
			? [
					{ label: 'Error SD', title: 'How far the curve sits from the target, as a standard deviation', before: `${report.before_stats.error_sd_db.toFixed(2)}`, after: `${report.after_stats.error_sd_db.toFixed(2)} dB` },
					{ label: 'Outside', title: 'The share of the fitted range outside the target tolerance', before: `${report.before_stats.outside_percent.toFixed(0)}%`, after: `${report.after_stats.outside_percent.toFixed(1)}%` },
				]
			: [],
	);
	const single = $derived.by(() => {
		if (!report) return [];
		const list = [];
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
			<span></span><span class="heading">Before</span><span class="heading">After</span>
			{#each compared as row (row.label)}
				<span class="label" title={row.title}>{row.label}</span>
				<span class="value numbers quiet">{row.before}</span>
				<span class="value numbers">{row.after}</span>
			{/each}
			{#each single as row (row.label)}
				<span class="label" title={row.title}>{row.label}</span>
				<span class="value numbers wide">{row.value}</span>
			{/each}
		</div>
	{:else}
		<p class="note">{studio.message || 'Pick a curve and a target to see how well the EQ fits.'}</p>
	{/if}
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
		grid-template-columns: minmax(0, 1fr) auto auto;
		align-items: baseline;
		gap: 6px 16px;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
		text-align: right;
	}
	.label {
		color: var(--text-quiet);
	}
	.value {
		text-align: right;
		white-space: nowrap;
	}
	.wide {
		grid-column: span 2;
	}
	.quiet {
		color: var(--text-quiet);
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
