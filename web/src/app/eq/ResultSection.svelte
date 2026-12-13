<script lang="ts">
	// How well the EQ fits, before and after, and the numbers to set it up with. The panel puts
	// its export and import under them.
	import Section from '../ui/Section.svelte';
	import type { Snippet } from 'svelte';
	import { decibelText } from '../../lib/numberText';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS, PREFERENCE_PICK } from '../library/modeWords';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';

	let { studio, actions }: { studio: Studio; actions?: Snippet } = $props();


	const report = $derived(studio.report);
	const solving = $derived(studio.status === 'solving' || studio.status === 'dragging');
	const stage = $derived(studio.shown && solving ? STAGE_LABELS[studio.shown.stage] : null);
	const rows = $derived.by(() => {
		if (!report) return [];
		const list = [{ label: 'Error SD', title: 'How far the curve the EQ fits sits from the target, before the EQ and after, as a standard deviation', value: `${report.before_stats.error_sd_db.toFixed(2)} to ${report.after_stats.error_sd_db.toFixed(2)} dB` }];
		if (studio.inputs.profile?.preamp) list.push({ label: 'Preamp', title: "What to set the software's preamp to", value: decibelText(report.preamp) });
		list.push(
			{ label: 'Biggest boost', title: 'The highest point of the EQ, before the preamp', value: decibelText(report.max_eq_db) },
			{ label: 'Volume change', title: "How much louder the EQ with its preamp makes things, K-weighted as loudness meters measure it", value: decibelText(report.volume_change_db) },
		);
		if (studio.timing) list.push({ label: 'Solve time', title: `${studio.timing.steps} steps`, value: `${Math.round(studio.timing.totalMs)} ms` });
		return list;
	});
</script>

<Section title="Result" aside={stage ?? undefined}>
	{#if studio.status === 'error'}
		<p class="note problem">{studio.message}</p>
	{:else if report}
		{#each rows as row (row.label)}
			<div class="list-row">
				<span class="label quiet" title={row.title}>{row.label}</span>
				<span class="numbers value end">{row.value}</span>
			</div>
		{/each}
	{:else}
		<p class="note">{studio.inputs.measurement ? studio.message : `${graphScale.versusPreference ? PREFERENCE_PICK : MODE_WORDS[deviceMode.current].pick} to see the EQ.`}</p>
	{/if}
	{#if actions}<div class="inline">{@render actions()}</div>{/if}
</Section>

<style>
	.quiet {
		color: var(--text-quiet);
	}
	.value {
		white-space: nowrap;
	}
</style>
