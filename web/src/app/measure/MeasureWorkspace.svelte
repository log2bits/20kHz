<script lang="ts">
	// The Measure screen: the mic, measuring, test signals and the live tools down the left, and
	// the graph of what was measured with its table under it. It reads the mic only while open.
	import MicSection from './MicSection.svelte';
	import SweepSection from './SweepSection.svelte';
	import SignalSection from './SignalSection.svelte';
	import LiveSection from './LiveSection.svelte';
	import MeasureGraph from './MeasureGraph.svelte';
	import MeasurementTable from './MeasurementTable.svelte';
	import { asLoadedCurve, type Measurement } from '../../lib/measure/measurement';
	import type { Measurer } from '../../lib/measure/measurer.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let {
		measurer,
		sources,
		smoothing = $bindable(),
		showDistortion = $bindable(),
	}: { measurer: Measurer; sources: Sources; smoothing: number; showDistortion: boolean } = $props();

	$effect(() => measurer.watch());

	let added = $state('');
	function add(measurement: Measurement) {
		sources.addOwn(asLoadedCurve(measurement, measurer.inputLabel), 'measured');
		added = `${measurement.name} is on the graph, and saved to My files.`;
	}
</script>

<div class="measure-workspace">
	<aside class="side-panel panel" aria-label="Measure">
		<div class="sections">
			<MicSection {measurer} />
			<SweepSection {measurer} />
			<SignalSection {measurer} />
			<LiveSection {measurer} />
		</div>
	</aside>
	<main class="center">
		<MeasureGraph {measurer} bind:smoothing bind:showDistortion />
		<MeasurementTable {measurer} onadd={add} />
		{#if added}<p class="added note" role="status">{added}</p>{/if}
	</main>
</div>

<style>
	.measure-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	/* The sections scroll inside the panel, a group apart. */
	.sections {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--group);
		overflow-y: auto;
	}
	.center {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.added {
		position: absolute;
		right: 24px;
		bottom: 12px;
		margin: 0;
	}
</style>
