<script lang="ts">
	import CurveFileInput from './CurveFileInput.svelte';
	import DfPicker from './DfPicker.svelte';
	import Panel from './Panel.svelte';
	import Planned from './Planned.svelte';
	import { COLORS } from '../lib/plot';
	import { GOAL_LABELS, type GoalMode } from '../lib/request';
	import { SAME_RIG, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { FitLimits } from '../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = Number(text);
		if (!Number.isFinite(value) || value <= 0) return;
		studio.update({ fitLimits: { ...studio.inputs.fitLimits, [key]: value } });
	}

	const isBounds = $derived(studio.inputs.goalMode === 'bounds_center' || studio.inputs.goalMode === 'keep_shape');
</script>

{#snippet rigPicker(label: string)}
	<DfPicker
		{setup}
		{label}
		value={setup.targetCompensationChoice}
		first={{ id: SAME_RIG, label: 'Same rig as the measurement' }}
		uploadSlot="targetCompensation"
		onchoose={(id) => setup.chooseTargetCompensation(id)}
	/>
	<details class="explain">
		<summary>Why does the rig matter?</summary>
		<p>
			A raw curve still has the ear of the rig it was made on in it, and every rig's ear is a bit different. A raw target made on a B&K 5128 won't line up with a measurement
			from a 711 coupler, mostly above 2 kHz.
		</p>
		<p>
			Pick the target's rig and the app takes that rig's DF off the target and the measurement rig's DF off the measurement. Both end up with no ear in them, so they can be
			compared.
		</p>
	</details>
{/snippet}

<Panel title="Target" swatch={COLORS.center} dashed>
	<div class="group">
		<label class="field">
			<span>Kind of target</span>
			<select value={studio.inputs.goalMode} onchange={(event) => studio.update({ goalMode: event.currentTarget.value as GoalMode })}>
				{#each Object.entries(GOAL_LABELS) as [mode, label] (mode)}
					<option value={mode}>{label}</option>
				{/each}
			</select>
		</label>
		{#if isBounds}
			<CurveFileInput {setup} slot="upper" label="Upper bound (DF-compensated)" />
			<CurveFileInput {setup} slot="lower" label="Lower bound (DF-compensated)" />
			<p class="hint">Bounds are always DF-compensated, so they work with a measurement from any rig.</p>
		{:else if studio.inputs.goalMode === 'target'}
			<CurveFileInput {setup} slot="target" label="Target curve" />
			<label class="check">
				<input type="checkbox" checked={studio.inputs.targetIsRaw} onchange={(event) => studio.update({ targetIsRaw: event.currentTarget.checked })} />
				Target includes the ear (raw)
			</label>
			{#if studio.inputs.targetIsRaw}
				{@render rigPicker('Target made on')}
			{:else}
				<p class="hint">A compensated target has the ear taken out already, so it works with a measurement from any rig.</p>
			{/if}
		{:else}
			<CurveFileInput {setup} slot="target" label="Other headphone" />
			{#if studio.inputs.measurementCompensated}
				<p class="hint">Treated as DF-compensated, like the measurement.</p>
			{:else}
				{@render rigPicker('Other headphone measured on')}
			{/if}
		{/if}
	</div>

	<div class="group">
		<h3>Fit</h3>
		<div class="row">
			<label class="field">
				<span>Fit up to</span>
				<select value={studio.inputs.fitMaxHz} onchange={(event) => studio.update({ fitMaxHz: Number(event.currentTarget.value) })}>
					{#each FIT_LIMITS_HZ as limit (limit)}
						<option value={limit}>{limit / 1000} kHz</option>
					{/each}
				</select>
			</label>
			<label class="field">
				<span>Seed</span>
				<input
					type="number"
					min="0"
					value={studio.inputs.seed}
					onchange={(event) => studio.update({ seed: Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)) })}
				/>
			</label>
		</div>
		<div class="row">
			<label class="field">
				<span>Peak Q from</span>
				<input inputmode="decimal" aria-label="Lowest peak Q" value={studio.inputs.fitLimits.peak_q_min} onchange={(event) => setFitLimit('peak_q_min', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>to</span>
				<input inputmode="decimal" aria-label="Highest peak Q" value={studio.inputs.fitLimits.peak_q_max} onchange={(event) => setFitLimit('peak_q_max', event.currentTarget.value)} />
			</label>
		</div>
		<div class="row">
			<label class="field">
				<span>Shelf Q from</span>
				<input inputmode="decimal" aria-label="Lowest shelf Q" value={studio.inputs.fitLimits.shelf_q_min} onchange={(event) => setFitLimit('shelf_q_min', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>to</span>
				<input inputmode="decimal" aria-label="Highest shelf Q" value={studio.inputs.fitLimits.shelf_q_max} onchange={(event) => setFitLimit('shelf_q_max', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>Shelves split at, Hz</span>
				<input inputmode="decimal" aria-label="Shelf split frequency" value={studio.inputs.fitLimits.shelf_split_hz} onchange={(event) => setFitLimit('shelf_split_hz', event.currentTarget.value)} />
			</label>
		</div>
		<p class="hint">These keep free filters sensible, inside what the device allows. Narrow peaks chase measurement noise, shelves overshoot past Q 1, and the split keeps a low shelf low and a high shelf high. Pinned filters only follow the device.</p>
		<label class="check">
			<input type="checkbox" checked={studio.inputs.zeroMean} onchange={(event) => studio.update({ zeroMean: event.currentTarget.checked })} />
			Keep loudness the same (zero-mean EQ)
		</label>
	</div>

	<div class="group">
		<Planned title="Target builder" detail="Start from any target and adjust the bass shelf, tilt and ear gain." when="Milestone 3" />
		<Planned title="Weighting curve" detail="Make some frequencies count more in the fit." when="Planned" />
	</div>
</Panel>

<style>
	.group {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h3 {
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
	.row {
		display: flex;
		gap: 10px;
		align-items: flex-end;
	}
	.row .field {
		font-size: 12px;
		color: var(--text-secondary);
	}
	.row select,
	.row input {
		height: 32px;
		box-sizing: border-box;
		font-size: 14px;
	}
	.row input {
		width: 5.5em;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	select {
		max-width: 100%;
	}
</style>
