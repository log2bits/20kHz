<script lang="ts">
	// Every number about the EQ on screen: loudness, how big it is, how well it fits, and how
	// long the solve took.
	import Panel from '../../ui/Panel.svelte';
	import Readouts, { type Readout } from '../../ui/Readouts.svelte';
	import { decibelText } from '../../lib/numberText';
	import { VOLUME_HINTS } from '../../lib/request';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const profile = $derived(studio.inputs.profile);
	const hint = $derived(profile ? VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'] : '');

	const readouts = $derived.by((): Readout[] => {
		const report = studio.report;
		if (!report) return [];
		const filters = studio.shown?.filters ?? [];
		const before = report.before_stats;
		const after = report.after_stats;
		const list: Readout[] = [{ label: 'Volume change', value: decibelText(report.volume_change_db), title: "The EQ's average change in loudness with the preamp, weighted the way hearing spreads over frequency." }];
		if (profile?.preamp) list.push({ label: 'Preamp', value: decibelText(report.preamp), title: 'What to set the app or device preamp to.' });
		list.push(
			{ label: 'Biggest boost', value: decibelText(report.max_eq_db), title: 'The highest point of the EQ, before the preamp.' },
			{ label: 'Average', value: decibelText(report.eq_erb_mean_db), title: 'The EQ before the preamp, weighted like the volume change.' },
			{ label: 'Filters in use', value: `${filters.filter((filter) => !isIdle(filter)).length} of ${filters.length}` },
			{ label: report.is_bounds ? 'Outside bounds' : 'Outside tolerance', value: `${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%`, title: 'Share of the fitted range, before and after the EQ.' },
			{ label: 'Error SD', value: `${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`, title: 'How far the curve sits from the target or the middle of the bounds, before and after.' },
		);
		const timing = studio.timing;
		if (timing) list.push({ label: 'Solve time', value: `${Math.round(timing.totalMs)} ms`, title: `${timing.steps} steps.` });
		return list;
	});
</script>

<Panel floating title="Numbers" bind:open {anchor} placeKey="numbers" width={300}>
	{#if readouts.length > 0}
		<Readouts {readouts} />
	{:else}
		<p class="panel-note">Pick a curve and a target, and add filters, to see numbers about the EQ.</p>
	{/if}
	{#if hint}<p class="panel-note">{hint}</p>{/if}
</Panel>
