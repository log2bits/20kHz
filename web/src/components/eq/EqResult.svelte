<script lang="ts">
	// How well the EQ fits, and what to set the preamp to. Numbers has the rest.
	import Section from '../../ui/Section.svelte';
	import Readouts, { type Readout } from '../../ui/Readouts.svelte';
	import NumbersPanel from './NumbersPanel.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { decibelText } from '../../lib/numberText';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, library }: { studio: Studio; library: Library } = $props();

	let showNumbers = $state(false);
	let numbersButton = $state<HTMLButtonElement | null>(null);

	const report = $derived(studio.report);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);

	const readouts = $derived.by((): Readout[] => {
		if (!report) return [];
		const before = report.before_stats;
		const after = report.after_stats;
		const list: Readout[] = [
			{ label: 'Error', value: `${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`, title: 'How far the curve sits from the target, before and after' },
			{ label: 'Outside', value: `${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%`, title: report.is_bounds ? 'Share outside the bounds' : 'Share outside the target tolerance' },
		];
		if (studio.inputs.profile?.preamp) list.push({ label: 'Preamp', value: decibelText(report.preamp), title: 'What to set the app or device preamp to' });
		list.push({ label: 'Volume', value: decibelText(report.volume_change_db), title: "The EQ's average change in loudness, with the preamp" });
		return list;
	});
</script>

<Section title="Result" help="result">
	{#if readouts.length > 0}
		<Readouts {readouts} />
	{:else}
		<p class="panel-note">Pick a target to see how well the EQ fits.</p>
	{/if}
	<div class="button-row">
		<button bind:this={numbersButton} onclick={() => (showNumbers = !showNumbers)} aria-expanded={showNumbers} disabled={!report}>Numbers</button>
		<button onclick={() => library.addFromEq('after')} disabled={!canAdd} title="Add the curve after this EQ to the curve list">Add result</button>
		<button onclick={() => library.addFromEq('eq')} disabled={!canAdd} title="Add the EQ's own curve to the curve list">Add EQ</button>
	</div>
</Section>

<NumbersPanel {studio} anchor={numbersButton} bind:open={showNumbers} />
