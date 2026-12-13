<script lang="ts">
	// The measurements and the RTA on one graph, with the smoothing and distortion switch
	// floating over its top right with the frame's buttons. Clicking a name in the key hides or shows it.
	import Graph from '../graph/Graph.svelte';
	import Select from '../ui/Select.svelte';
	import Switch from '../ui/Switch.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { showInFrame } from '../shell/frameControls.svelte';
	import { measureLines, RTA_ID } from './measureLines';
	import type { Measurer } from '../../lib/measure/measurer.svelte';

	let { measurer, smoothing = $bindable(), showDistortion = $bindable() }: { measurer: Measurer; smoothing: number; showDistortion: boolean } = $props();

	const SMOOTHINGS = [
		{ value: '0', label: 'No smoothing' },
		...[48, 24, 12, 6, 3].map((fraction) => ({ value: String(fraction), label: `1/${fraction} octave` })),
	];

	const lines = $derived(measureLines(measurer.measurements, measurer.rta, smoothing, showDistortion));
	const title = $derived(measurer.measurements.length ? 'Measurements' : 'Nothing measured yet');
	showInFrame(corner);
</script>

{#snippet corner()}
	<div class="corner control">
		<Switch checked={showDistortion} label="Distortion" onchange={(on) => (showDistortion = on)}><span title="Each sweep's harmonics, drawn as a level under it">Distortion</span></Switch>
	</div>
	<div class="smoothing"><Select ariaLabel="Smoothing" value={String(smoothing)} choices={SMOOTHINGS} onchange={(value) => (smoothing = Number(value))} /></div>
{/snippet}

<div class="measure-graph">
	<Graph {title} frequencies={DISPLAY_GRID} series={lines.series} yDomain={lines.domain} keyRows={lines.keyRows} onKeyName={(id) => id !== RTA_ID && measurer.toggleHidden(id)} />
	{#if measurer.measurements.length === 0 && !measurer.rta}
		<p class="empty note">Press Measure to play a sweep, or turn on the RTA and play pink noise.</p>
	{/if}
</div>

<style>
	.measure-graph {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.corner {
		padding: 0;
	}
	.smoothing {
		width: 140px;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 45%;
		transform: translate(-50%, -50%);
		margin: 0;
	}
</style>
