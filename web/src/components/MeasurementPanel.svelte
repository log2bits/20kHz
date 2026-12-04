<script lang="ts">
	import CurveFileInput from './CurveFileInput.svelte';
	import Panel from './Panel.svelte';
	import Planned from './Planned.svelte';
	import { COLORS } from '../lib/plot';
	import { CUSTOM_COMPENSATION, NO_COMPENSATION, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();
</script>

<Panel title="Measurement" swatch={COLORS.before}>
	<div class="group">
		<CurveFileInput {setup} slot="measurement" label="Frequency response (pick two files for left and right)" multiple />
		<label class="check">
			<input type="checkbox" checked={studio.inputs.measurementCompensated} onchange={(event) => studio.update({ measurementCompensated: event.currentTarget.checked })} />
			Already DF-compensated
		</label>
	</div>

	<div class="group">
		<label class="field">
			<span>DF compensation</span>
			<select value={setup.compensationChoice} onchange={(event) => setup.chooseCompensation(event.currentTarget.value)}>
				<option value={NO_COMPENSATION}>None</option>
				{#each setup.compensations as compensation (compensation.id)}
					<option value={compensation.id}>{compensation.name}</option>
				{/each}
				<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
			</select>
		</label>
		{#if setup.compensationChoice === CUSTOM_COMPENSATION}
			<CurveFileInput {setup} slot="compensation" label="DF curve" />
		{/if}
		<p class="hint">Taken off a raw measurement and a raw target, so both are compared without the ear.</p>
	</div>

	<div class="group">
		<Planned title="Fix what the parser found" detail="Pick the frequency and level columns and the units by hand." when="Planned" />
		<Planned title="Rig, source and measurer" detail="Credit shown on every graph, with IEM or over-ear and pads or tips." when="Planned" />
		<Planned title="Rig guesser" detail="Guesses the rig, raw or compensated, and IEM or over-ear from the curve." when="Milestone 6" />
		<Planned title="Smoothing" detail="1/3, 1/6, 1/12 or 1/24 octave, on the graph only." when="Planned" />
		<Planned title="Curve math" detail="Average, subtract, normalize, tilt and align curves into a new one." when="Planned" />
		<Planned title="Trace a graph image" detail="Click two points per axis, then along the curve." when="Milestone 6" />
	</div>
</Panel>

<style>
	.group {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	select {
		max-width: 100%;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
</style>
