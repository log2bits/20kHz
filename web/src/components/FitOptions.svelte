<script lang="ts">
	import Planned from './Planned.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { FitLimits } from '../lib/types';

	/** How far up the fit goes and which Q ranges free filters can use. */
	let { studio }: { studio: Studio } = $props();

	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = Number(text);
		if (!Number.isFinite(value) || value <= 0) return;
		studio.update({ fitLimits: { ...studio.inputs.fitLimits, [key]: value } });
	}
</script>

<div class="fit-options">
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
	<Planned title="Target builder" detail="Start from any target and adjust the bass shelf, tilt and ear gain." when="Milestone 3" />
	<Planned title="Weighting curve" detail="Make some frequencies count more in the fit." when="Planned" />
</div>

<style>
	.fit-options {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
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
</style>
