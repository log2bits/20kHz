<script lang="ts">
	import Panel from './Panel.svelte';
	import Planned from './Planned.svelte';
	import type { BoundsMode, Library, LibraryItem } from '../lib/library.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { FitLimits } from '../lib/types';

	let { studio, library }: { studio: Studio; library: Library } = $props();

	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];

	const curves = $derived(library.items.filter((item) => item.kind === 'curve'));
	const goals = $derived(library.items.filter((item) => item.id !== library.eq.measurementId));
	const goal = $derived(library.goal);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && goal !== undefined);

	function goalLabel(item: LibraryItem): string {
		if (item.kind === 'bounds') return `${item.name} (bounds)`;
		return item.role === 'target' ? `${item.name} (target)` : `${item.name} (match it)`;
	}

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = Number(text);
		if (!Number.isFinite(value) || value <= 0) return;
		studio.update({ fitLimits: { ...studio.inputs.fitLimits, [key]: value } });
	}
</script>

<Panel title="EQ">
	<label class="toggle">
		<input type="checkbox" checked={library.eq.enabled} onchange={(event) => library.setEq({ enabled: event.currentTarget.checked })} />
		Make an EQ that moves one curve toward another
	</label>

	{#if library.eq.enabled}
		{#if curves.length === 0 || goals.length === 0}
			<p class="hint">Add a measurement and a target under Curves first.</p>
		{/if}
		<label class="field">
			<span>Measurement, the curve to EQ</span>
			<select value={library.eq.measurementId ?? ''} onchange={(event) => library.setEq({ measurementId: event.currentTarget.value || null })}>
				<option value="" disabled>Pick a curve</option>
				{#each curves as item (item.id)}
					<option value={item.id}>{item.name}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			<span>Goal, what it should sound like</span>
			<select value={library.eq.goalId ?? ''} onchange={(event) => library.setEq({ goalId: event.currentTarget.value || null })}>
				<option value="" disabled>Pick a curve</option>
				{#each goals as item (item.id)}
					<option value={item.id}>{goalLabel(item)}</option>
				{/each}
			</select>
		</label>
		{#if goal?.kind === 'bounds'}
			<label class="field">
				<span>Inside the bounds</span>
				<select value={library.eq.boundsMode} onchange={(event) => library.setEq({ boundsMode: event.currentTarget.value as BoundsMode })}>
					<option value="bounds_center">Pull toward the middle</option>
					<option value="keep_shape">Keep the headphone's shape</option>
				</select>
			</label>
		{:else if goal?.kind === 'curve' && goal.role === 'response'}
			<p class="hint">The goal is another headphone, so the EQ makes the measurement sound like it.</p>
		{/if}
		<p class="hint">Each curve's DF compensation, from its settings, is used here too.</p>

		<details class="fit">
			<summary>Fit options</summary>
			<div class="fit-body">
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
				<p class="hint">
					These keep free filters sensible, inside what the device allows. Narrow peaks chase measurement noise, shelves overshoot past Q 1, and the split keeps a low shelf low and
					a high shelf high. Pinned filters only follow the device.
				</p>
				<label class="check">
					<input type="checkbox" checked={studio.inputs.zeroMean} onchange={(event) => studio.update({ zeroMean: event.currentTarget.checked })} />
					Keep loudness the same (zero-mean EQ)
				</label>
				<Planned title="Target builder" detail="Start from any target and adjust the bass shelf, tilt and ear gain." when="Milestone 3" />
				<Planned title="Weighting curve" detail="Make some frequencies count more in the fit." when="Planned" />
			</div>
		</details>

		<div class="add">
			<button onclick={() => library.addFromEq('after')} disabled={!canAdd}>Add the result as a curve</button>
			<button onclick={() => library.addFromEq('eq')} disabled={!canAdd}>Add the EQ as a curve</button>
		</div>
	{/if}
</Panel>

<style>
	.toggle,
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	select {
		max-width: 100%;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.fit summary {
		cursor: pointer;
		color: var(--text-secondary);
		width: fit-content;
	}
	.fit-body {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 8px;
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
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.add button {
		font-size: 12.5px;
	}
</style>
