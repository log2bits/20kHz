<script lang="ts">
	import type { Studio } from '../lib/studio.svelte';
	import { checkProfile, profileWithFilterCount } from '../lib/core';
	import { curveFromFiles, EXAMPLES, fetchExampleCurve, type Example, type LoadedCurve } from '../lib/loading';
	import { GOAL_LABELS, type GoalMode } from '../lib/request';
	import type { DeviceProfile, NamedCurve } from '../lib/types';

	interface Props {
		studio: Studio;
		profiles: DeviceProfile[];
		compensations: NamedCurve[];
	}

	let { studio, profiles, compensations }: Props = $props();

	type CurveSlot = 'measurement' | 'compensation' | 'upper' | 'lower' | 'target';
	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];
	const CUSTOM = 'custom';
	const NONE = 'none';

	let notes = $state<Partial<Record<CurveSlot, LoadedCurve>>>({});
	let compensationChoice = $state(NONE);
	let profileName = $state('');
	let customProfiles = $state<DeviceProfile[]>([]);
	let filterCount = $state(10);
	let loadError = $state('');

	const allProfiles = $derived([...profiles, ...customProfiles]);
	const baseProfile = $derived(allProfiles.find((p) => p.name === profileName) ?? null);
	const isUniform = $derived(baseProfile !== null && !Array.isArray(baseProfile.slots));
	const isBounds = $derived(studio.inputs.goalMode === 'bounds_center' || studio.inputs.goalMode === 'keep_shape');

	function errorText(error: unknown): string {
		return error instanceof Error ? error.message : String(error);
	}

	function setCurve(slot: CurveSlot, loaded: LoadedCurve) {
		notes[slot] = loaded;
		studio.update({ [slot]: loaded.curve });
	}

	async function upload(slot: CurveSlot, event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (!input.files || input.files.length === 0) return;
		loadError = '';
		try {
			setCurve(slot, await curveFromFiles(input.files));
		} catch (error) {
			loadError = `${input.files[0].name}: ${errorText(error)}`;
		}
		input.value = '';
	}

	function chooseCompensation(id: string) {
		compensationChoice = id;
		if (id === CUSTOM) return;
		const builtin = compensations.find((c) => c.id === id);
		delete notes.compensation;
		studio.update({ compensation: builtin ? builtin.curve : null });
	}

	function applyProfile() {
		if (!baseProfile) {
			studio.update({ profile: null });
			return;
		}
		try {
			const profile = isUniform ? profileWithFilterCount(baseProfile, filterCount) : baseProfile;
			studio.update({ profile });
		} catch (error) {
			loadError = errorText(error);
		}
	}

	function chooseProfile(name: string) {
		profileName = name;
		const chosen = allProfiles.find((p) => p.name === name);
		if (chosen && !Array.isArray(chosen.slots)) filterCount = chosen.slots.count;
		applyProfile();
	}

	async function uploadProfile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			const profile = checkProfile(await file.text());
			customProfiles = [...customProfiles.filter((p) => p.name !== profile.name), profile];
			chooseProfile(profile.name);
		} catch (error) {
			loadError = `${file.name}: ${errorText(error)}`;
		}
		input.value = '';
	}

	async function loadExample(example: Example) {
		loadError = '';
		try {
			const measurement = await fetchExampleCurve(example.measurement);
			const goalCurves =
				example.goal.mode === 'bounds_center'
					? { upper: await fetchExampleCurve([example.goal.upper]), lower: await fetchExampleCurve([example.goal.lower]) }
					: { target: await fetchExampleCurve([example.goal.target]) };
			notes = { measurement, ...goalCurves };
			compensationChoice = example.compensation ?? NONE;
			profileName = example.profile;
			const profile = allProfiles.find((p) => p.name === example.profile)!;
			if (!Array.isArray(profile.slots)) filterCount = profile.slots.count;
			studio.update({
				measurement: measurement.curve,
				measurementCompensated: false,
				compensation: compensations.find((c) => c.id === example.compensation)?.curve ?? null,
				goalMode: example.goal.mode,
				upper: goalCurves.upper?.curve ?? null,
				lower: goalCurves.lower?.curve ?? null,
				target: goalCurves.target?.curve ?? null,
				targetIsRaw: true,
				profile,
			});
		} catch (error) {
			loadError = errorText(error);
		}
	}
</script>

{#snippet curveInput(slot: CurveSlot, label: string, multiple: boolean)}
	<div class="field">
		<label>
			<span>{label}</span>
			<input type="file" accept=".txt,.csv,.json,.tsv,.dat,text/*" {multiple} onchange={(event) => upload(slot, event)} />
		</label>
		{#if notes[slot]}
			<div class="note">
				<strong>{notes[slot]!.curve.meta.name}</strong>: {notes[slot]!.note}
				{#each notes[slot]!.warnings as warning, i (i)}<div class="warning">{warning}</div>{/each}
			</div>
		{/if}
	</div>
{/snippet}

<section class="inputs" aria-label="Inputs">
	{#if import.meta.env.DEV}
		<div class="examples">
			<span class="muted">Dev examples:</span>
			{#each EXAMPLES as example (example.label)}
				<button onclick={() => loadExample(example)}>{example.label}</button>
			{/each}
		</div>
	{/if}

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

	<div class="field">
		<label>
			<span>DF compensation</span>
			<select value={compensationChoice} onchange={(event) => chooseCompensation(event.currentTarget.value)}>
				<option value={NONE}>None</option>
				{#each compensations as compensation (compensation.id)}
					<option value={compensation.id}>{compensation.name}</option>
				{/each}
				<option value={CUSTOM}>Upload a DF curve</option>
			</select>
		</label>
	</div>
	{#if compensationChoice === CUSTOM}
		{@render curveInput('compensation', 'DF curve', false)}
	{/if}

	<h2>Goal</h2>
	<div class="field">
		<select value={studio.inputs.goalMode} onchange={(event) => studio.update({ goalMode: event.currentTarget.value as GoalMode })}>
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
			<input
				type="checkbox"
				checked={studio.inputs.targetIsRaw}
				onchange={(event) => studio.update({ targetIsRaw: event.currentTarget.checked })}
			/>
			Target includes the ear (raw, gets the DF removed)
		</label>
	{:else}
		{@render curveInput('target', 'Other headphone, same rig', false)}
	{/if}

	<h2>Device</h2>
	<div class="field row">
		<select value={profileName} onchange={(event) => chooseProfile(event.currentTarget.value)} aria-label="Device profile">
			<option value="" disabled>Pick a profile</option>
			{#each allProfiles as profile (profile.name)}
				<option value={profile.name}>{profile.name}</option>
			{/each}
		</select>
		{#if isUniform}
			<label class="inline">
				Filters
				<input
					type="number"
					min="1"
					max="31"
					bind:value={filterCount}
					onchange={applyProfile}
					style="width: 4.5em"
				/>
			</label>
		{/if}
	</div>
	<label class="upload-profile">
		<span class="muted">Or upload a profile JSON</span>
		<input type="file" accept=".json,application/json" onchange={uploadProfile} />
	</label>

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

	{#if loadError}<p class="error">{loadError}</p>{/if}
</section>

<style>
	.inputs {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		font-size: 13px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		margin-top: 10px;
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
	.examples {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
		padding: 8px;
		border: 1px dashed var(--border);
		border-radius: var(--radius);
	}
	.examples button {
		font-size: 12px;
	}
	.upload-profile {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
</style>
