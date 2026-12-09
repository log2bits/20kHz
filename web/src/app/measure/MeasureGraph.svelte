<script lang="ts">
	// The measurements and the RTA on one graph, with the smoothing and distortion switch in its
	// corner. Clicking a name in the key hides or shows it.
	import Graph from '../graph/Graph.svelte';
	import Select from '../ui/Select.svelte';
	import Switch from '../ui/Switch.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { measureLines, RTA_ID } from './measureLines';
	import type { Measurer } from '../../lib/measure/measurer.svelte';

	let { measurer, smoothing = $bindable(), showDistortion = $bindable() }: { measurer: Measurer; smoothing: number; showDistortion: boolean } = $props();

	const SMOOTHINGS = [
		{ value: '0', label: 'No smoothing' },
		...[48, 24, 12, 6, 3].map((fraction) => ({ value: String(fraction), label: `1/${fraction} octave` })),
	];

	const lines = $derived(measureLines(measurer.measurements, measurer.rta, smoothing, showDistortion));
	const title = $derived(measurer.measurements.length ? 'Measurements' : 'Nothing measured yet');
</script>

<div class="measure-graph">
	{#snippet corner()}
		<div class="corner">
			<Switch checked={showDistortion} label="Distortion" onchange={(on) => (showDistortion = on)}><span title="Each sweep's harmonics, drawn as a level under it">Distortion</span></Switch>
			<Select ariaLabel="Smoothing" value={String(smoothing)} choices={SMOOTHINGS} onchange={(value) => (smoothing = Number(value))} />
		</div>
	{/snippet}
	<Graph {title} frequencies={DISPLAY_GRID} series={lines.series} yDomain={lines.domain} regionNames="below" keyRows={lines.keyRows} onKeyName={(id) => id !== RTA_ID && measurer.toggleHidden(id)} {corner} />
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
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 4px 4px 4px 8px;
		border-radius: 6px;
		background: var(--surface-0);
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 45%;
		transform: translate(-50%, -50%);
		margin: 0;
	}
</style>
