<script lang="ts">
	// The Measure screen: the mic, measuring, test signals and the live tools down the left, and
	// the graph of what was measured with its table under it. It reads the mic only while open.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import MicSection from './MicSection.svelte';
	import SweepSection from './SweepSection.svelte';
	import SignalSection from './SignalSection.svelte';
	import LiveSection from './LiveSection.svelte';
	import MeasureGraph from './MeasureGraph.svelte';
	import MeasurementTable from './MeasurementTable.svelte';
	import { asLoadedCurve, type Measurement } from '../../lib/measure/measurement';
	import type { Measurer } from '../../lib/measure/measurer.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let {
		measurer,
		player,
		sources,
		workspaces,
		smoothing = $bindable(),
		showDistortion = $bindable(),
	}: { measurer: Measurer; player: Player; sources: Sources; workspaces: Workspaces; smoothing: number; showDistortion: boolean } = $props();

	$effect(() => measurer.watch());

	let added = $state('');
	function add(measurement: Measurement) {
		sources.addRawCurve(asLoadedCurve(measurement, measurer.inputLabel));
		added = `${measurement.name} is in the library.`;
	}
</script>

<div class="measure-workspace">
	<aside class="column" aria-label="Measure">
		<div class="scroll">
			<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
			<MicSection {measurer} />
			<SweepSection {measurer} />
			<SignalSection {measurer} />
			<LiveSection {measurer} />
		</div>
		<PlayerDock {player} />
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
	.column {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		background: var(--surface-1);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}
	.center {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 0 12px 0 0;
		overflow: hidden;
	}
	.added {
		position: absolute;
		right: 24px;
		bottom: 12px;
		margin: 0;
	}
</style>
