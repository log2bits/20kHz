<script lang="ts">
	import Planned from './Planned.svelte';
	import { GOAL_LABELS, type GoalMode } from '../lib/request';
	import { CUSTOM_COMPENSATION, NO_COMPENSATION, type CurveSlot, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];
	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';

	const isBounds = $derived(studio.inputs.goalMode === 'bounds_center' || studio.inputs.goalMode === 'keep_shape');

	function filesFrom(event: Event & { currentTarget: HTMLInputElement }): File[] {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		return files;
	}
</script>

{#snippet curveInput(slot: CurveSlot, label: string, multiple: boolean)}
	<div class="field">
		<label>
			<span>{label}</span>
			<input type="file" accept={CURVE_FILES} {multiple} onchange={(event) => setup.loadFiles(slot, filesFrom(event))} />
		</label>
		{#if setup.loaded[slot]}
			{@const loaded = setup.loaded[slot]!}
			<div class="note">
				<strong>{loaded.curve.meta.name}</strong>: {loaded.note}
				{#each loaded.warnings as warning, i (i)}<div class="warning">{warning}</div>{/each}
			</div>
		{/if}
	</div>
{/snippet}

<div class="setup">
	<section>
		<h2>Measurement</h2>
		{@render curveInput('measurement', 'Frequency response (pick two files for left and right)', true)}
		<label class="check">
			<input
				type="checkbox"
				checked={studio.inputs.measurementCompensated}
				onchange={(event) => studio.update({ measurementCompensated: event.currentTarget.checked })}
			/>
			Already DF-compensated
		</label>
		<Planned title="Fix what the parser found" detail="Pick the frequency and level columns and the units by hand." when="Planned" />
		<Planned title="Rig, source and measurer" detail="Credit shown on every graph, with IEM or over-ear and pads or tips." when="Planned" />
		<Planned title="Trace a graph image" detail="Click two points per axis, then along the curve." when="Milestone 6" />
	</section>

	<section>
		<h2>Compensation</h2>
		<div class="field">
			<label>
				<span>DF compensation</span>
				<select value={setup.compensationChoice} onchange={(event) => setup.chooseCompensation(event.currentTarget.value)}>
					<option value={NO_COMPENSATION}>None</option>
					{#each setup.compensations as compensation (compensation.id)}
						<option value={compensation.id}>{compensation.name}</option>
					{/each}
					<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
				</select>
			</label>
		</div>
		{#if setup.compensationChoice === CUSTOM_COMPENSATION}
			{@render curveInput('compensation', 'DF curve', false)}
		{/if}
		<Planned title="Rig guesser" detail="Guesses the rig, raw or compensated, and IEM or over-ear from the curve." when="Milestone 6" />
	</section>

	<section>
		<h2>Goal</h2>
		<div class="field">
			<select value={studio.inputs.goalMode} onchange={(event) => studio.update({ goalMode: event.currentTarget.value as GoalMode })} aria-label="Goal">
				{#each Object.entries(GOAL_LABELS) as [mode, label] (mode)}
					<option value={mode}>{label}</option>
				{/each}
			</select>
		</div>
		{#if isBounds}
			{@render curveInput('upper', 'Upper bound (DF-compensated)', false)}
			{@render curveInput('lower', 'Lower bound (DF-compensated)', false)}
		{:else if studio.inputs.goalMode === 'target'}
			{@render curveInput('target', 'Target curve', false)}
			<label class="check">
				<input type="checkbox" checked={studio.inputs.targetIsRaw} onchange={(event) => studio.update({ targetIsRaw: event.currentTarget.checked })} />
				Target includes the ear (raw, gets the DF removed)
			</label>
		{:else}
			{@render curveInput('target', 'Other headphone, same rig', false)}
		{/if}
		<Planned title="Target builder" detail="Start from any target and adjust the bass shelf, tilt and ear gain." when="Milestone 3" />
		<Planned title="Convert a target between rigs" detail="Swap one rig's DF for another's." when="Planned" />
	</section>

	<section>
		<h2>Device</h2>
		<div class="field row">
			<select value={setup.profileName} onchange={(event) => setup.chooseProfile(event.currentTarget.value)} aria-label="Device profile">
				<option value="" disabled>Pick a profile</option>
				{#each setup.allProfiles as profile (profile.name)}
					<option value={profile.name}>{profile.name}</option>
				{/each}
			</select>
			{#if setup.isUniform}
				<label class="inline">
					Filters
					<input type="number" min="1" max="31" bind:value={setup.filterCount} onchange={() => setup.applyProfile()} style="width: 4.5em" />
				</label>
			{/if}
		</div>
		<label class="upload">
			<span class="muted">Or upload a profile JSON</span>
			<input type="file" accept=".json,application/json" onchange={(event) => filesFrom(event).forEach((file) => setup.uploadProfile(file))} />
		</label>
		<Planned title="Edit a profile" detail="Change slot ranges, steps and types, then save or share the JSON." when="Planned" />
	</section>

	<section>
		<h2>Options</h2>
		<div class="field row">
			<label class="inline">
				Fit up to
				<select value={studio.inputs.fitMaxHz} onchange={(event) => studio.update({ fitMaxHz: Number(event.currentTarget.value) })}>
					{#each FIT_LIMITS_HZ as limit (limit)}
						<option value={limit}>{limit / 1000} kHz</option>
					{/each}
				</select>
			</label>
			<label class="inline">
				Seed
				<input
					type="number"
					min="0"
					value={studio.inputs.seed}
					onchange={(event) => studio.update({ seed: Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)) })}
					style="width: 5em"
				/>
			</label>
		</div>
		<label class="check">
			<input type="checkbox" checked={studio.inputs.zeroMean} onchange={(event) => studio.update({ zeroMean: event.currentTarget.checked })} />
			Keep loudness the same (zero-mean EQ)
		</label>
		<Planned title="Weighting curve" detail="Make some frequencies count more in the fit." when="Planned" />
	</section>

	{#if setup.loadError}<p class="error">{setup.loadError}</p>{/if}
</div>

<style>
	.setup {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.field > label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.row {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.inline {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	input[type='file'] {
		max-width: 100%;
		font-size: 12px;
	}
	select {
		max-width: 100%;
	}
	.note {
		font-size: 12px;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}
	.warning {
		color: var(--series-2);
	}
	.error {
		color: var(--danger);
		margin: 0;
	}
	.upload {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
</style>
