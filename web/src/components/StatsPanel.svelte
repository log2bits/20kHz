<script lang="ts">
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import { VOLUME_HINTS } from '../lib/request';

	/** Numbers about the EQ on screen: loudness, how big it is, and how well it fits. */
	let { studio }: { studio: Studio } = $props();

	const report = $derived(studio.report);
	const profile = $derived(studio.inputs.profile);
	const filters = $derived(studio.shown?.filters ?? []);
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const fitLabel = $derived(report?.is_bounds ? 'Outside the bounds' : 'Outside the tolerance');
	const hint = $derived(profile ? VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'] : '');

	function decibels(value: number): string {
		const rounded = Math.round(value * 10) / 10;
		return `${rounded > 0 ? '+' : ''}${rounded === 0 ? '0.0' : rounded.toFixed(1)} dB`;
	}

	const rows = $derived.by((): { label: string; value: string; detail?: string }[] => {
		if (!report) return [];
		const before = report.before_stats;
		const after = report.after_stats;
		const list: { label: string; value: string; detail?: string }[] = [
			{ label: 'Volume change', value: decibels(report.volume_change_db), detail: "The EQ's average change in loudness with the preamp, weighted the way hearing spreads over frequency." },
		];
		if (profile?.preamp) list.push({ label: 'Preamp', value: decibels(report.preamp), detail: 'What to set the app or device preamp to.' });
		list.push(
			{ label: 'Highest point of the EQ', value: decibels(report.max_eq_db), detail: 'The biggest boost, before the preamp.' },
			{ label: 'Average of the EQ', value: decibels(report.eq_erb_mean_db), detail: 'Before the preamp, weighted like the volume change.' },
			{ label: 'Filters in use', value: `${inUse} of ${filters.length}` },
			{ label: fitLabel, value: `${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%`, detail: 'Share of the fitted range, before and after the EQ.' },
			{ label: 'Error SD', value: `${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`, detail: 'How far the curve sits from the target or the middle of the bounds, before and after.' },
		);
		const timing = studio.timing;
		if (timing) list.push({ label: 'Solve time', value: `${Math.round(timing.totalMs)} ms`, detail: `${timing.steps} steps.` });
		return list;
	});
</script>

<div class="stats">
	{#if rows.length === 0}
		<p class="note">Pick a measurement and a target, and add filters, to see numbers about the EQ.</p>
	{:else}
		<dl>
			{#each rows as row (row.label)}
				<div class="row" title={row.detail}>
					<dt>{row.label}</dt>
					<dd>{row.value}</dd>
				</div>
			{/each}
		</dl>
	{/if}
	{#if hint}<p class="note">{hint}</p>{/if}
</div>

<style>
	.stats {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
	}
	.row {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 5px 0;
		border-bottom: 1px solid var(--grid);
	}
	.row:last-child {
		border-bottom: none;
	}
	dt {
		color: var(--text-secondary);
		font-size: var(--text-body);
	}
	dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--text-body);
		color: var(--text);
		white-space: nowrap;
	}
	.note {
		margin: 0;
		font-size: var(--text-detail);
		color: var(--muted);
	}
</style>
