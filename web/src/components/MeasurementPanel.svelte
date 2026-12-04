<script lang="ts">
	import CurveFileInput from './CurveFileInput.svelte';
	import DfPicker from './DfPicker.svelte';
	import Panel from './Panel.svelte';
	import Planned from './Planned.svelte';
	import { COLORS } from '../lib/plot';
	import { NO_COMPENSATION, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();
</script>

<Panel title="Measurement" swatch={COLORS.before}>
	<div class="group">
		<CurveFileInput {setup} slot="measurement" label="Frequency response (pick two files for left and right)" multiple />
	</div>

	<div class="group">
		<DfPicker
			{setup}
			label="Measured on (DF compensation)"
			value={setup.compensationChoice}
			first={{ id: NO_COMPENSATION, label: 'None' }}
			uploadSlot="compensation"
			onchoose={(id) => setup.chooseCompensation(id)}
		/>
		<label class="check">
			<input type="checkbox" checked={studio.inputs.measurementCompensated} onchange={(event) => studio.update({ measurementCompensated: event.currentTarget.checked })} />
			Already DF-compensated
		</label>
		<details class="explain">
			<summary>What's DF compensation?</summary>
			<p>
				Measurements are made on a fake head or ear, and every ear boosts sound around 3 kHz by 10 dB or more. That bump comes from the shape of the ear canal. Everyone hears it in
				everything, so it isn't something to EQ away.
			</p>
			<p>
				A diffuse field (DF) curve is what one rig's ear does to sound coming evenly from every direction. Taking it off the measurement leaves what the headphone itself does,
				and that's what gets compared to the target.
			</p>
			<p>
				Pick the rig the measurement was made on. Sites usually say, like "B&K 5128" or "711 coupler". If the graph you downloaded has no big bump around 3 kHz, the site already
				took it off, so tick Already DF-compensated.
			</p>
		</details>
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
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
</style>
