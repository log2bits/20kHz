<script lang="ts">
	import Help from './Help.svelte';
	import Planned from './Planned.svelte';
	import RangeInput from './RangeInput.svelte';
	import { rangeMax, rangeMin, sameSlot } from '../lib/profileEdit';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { FitLimits, SlotType, ValueRange } from '../lib/types';

	/** Every setting behind the EQ: the device's limits a preset fills in, and how the fit runs. */
	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const MAX_FILTERS = 31;
	const FIT_LIMITS_HZ = [20000, 16000, 10000, 8000];
	const FIT_FLOORS_HZ = [20, 30, 50, 80, 100, 150, 200];
	const TYPE_LIMIT_FIELDS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];
	const RANGE_FIELDS: { field: 'fc' | 'gain' | 'q'; label: string }[] = [
		{ field: 'fc', label: 'Hz' },
		{ field: 'gain', label: 'dB' },
		{ field: 'q', label: 'Q' },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const typeLimits = $derived(studio.inputs.typeLimits);
	const fitLimits = $derived(studio.inputs.fitLimits);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));

	/** The shared range, or the span of them all when the filters differ. */
	function rangeOf(field: 'fc' | 'gain' | 'q'): ValueRange {
		if (allSame) return slots[0][field];
		return [Math.min(...slots.map((slot) => rangeMin(slot[field]))), Math.max(...slots.map((slot) => rangeMax(slot[field])))];
	}

	function numberFrom(text: string): number | null {
		const value = Number(text);
		return text.trim() === '' || !Number.isFinite(value) ? null : value;
	}

	/** Empty means no limit. */
	function setTypeLimit(type: SlotType, text: string) {
		const value = numberFrom(text);
		studio.update({ typeLimits: { ...typeLimits, [type]: value === null ? null : Math.max(0, Math.floor(value)) } });
	}

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = numberFrom(text);
		if (value === null || value <= 0) return;
		studio.update({ fitLimits: { ...fitLimits, [key]: value } });
	}

	function download() {
		if (!profile) return;
		const blob = new Blob([JSON.stringify({ ...$state.snapshot(profile), slots }, null, '\t')], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `${profile.name}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<div class="parameters">
	{#if profile?.notes}<p class="note">{profile.notes}</p>{/if}

	{#if profile}
		<section>
			<h3>
				Filters
				<Help title="Filters">
					<p>Most filters is the most the solver may use. It uses as few as it needs.</p>
					<p>The type limits are the most of each type. Empty is no limit. The solver picks each filter's type itself and leaves out filters it doesn't need.</p>
				</Help>
			</h3>
			<div class="row">
				<label class="field">
					<span>Most filters</span>
					<input
						class="number"
						type="number"
						min="0"
						max={MAX_FILTERS}
						value={slots.length}
						onchange={(event) => setup.setFilterCount(Number(event.currentTarget.value))}
					/>
				</label>
				{#each TYPE_LIMIT_FIELDS as { type, label } (type)}
					<label class="field">
						<span>{label}</span>
						<input class="number" type="number" min="0" placeholder="any" value={typeLimits[type] ?? ''} onchange={(event) => setTypeLimit(type, event.currentTarget.value)} />
					</label>
				{/each}
			</div>
		</section>

		<section>
			<h3>Device</h3>
			<div class="row">
				<label class="field">
					<span>Sample rate, Hz</span>
					<input
						class="number wide"
						inputmode="numeric"
						value={profile.sample_rate}
						onchange={(event) => {
							const rate = numberFrom(event.currentTarget.value);
							if (rate && rate > 0) setup.editDevice({ sample_rate: rate });
						}}
					/>
				</label>
				<label class="check">
					<input type="checkbox" checked={profile.preamp} onchange={(event) => setup.editDevice({ preamp: event.currentTarget.checked })} />
					Has a preamp
				</label>
			</div>
		</section>

		{#if slots.length > 0}
			<section>
				<h3>
					Every filter's range
					<Help title="Filter ranges">
						<p>The lowest and highest value and the step each filter can take, set on every filter at once. A filter's Limits button in the table sets just that one.</p>
						<p>When the filters have their own ranges, these show the span of them all.</p>
					</Help>
				</h3>
				<div class="ranges">
					<div class="columns" aria-hidden="true"><span></span><span></span><span>min</span><span>max</span><span>step</span></div>
					{#each RANGE_FIELDS as { field, label } (field)}
						<RangeInput {label} range={rangeOf(field)} onchange={(range) => setup.setEveryRange(field, range)} />
					{/each}
				</div>
				{#if !allSame}<p class="note">Filters differ, so these show the span of them all.</p>{/if}
			</section>
		{/if}
	{/if}

	<section>
		<h3>
			Fit
			<Help title="Fit limits">
				<p>These keep the filters the solver places sensible, inside the ranges above. Narrow peaks chase measurement noise, shelves overshoot past Q 1, and the split keeps a low shelf low and a high shelf high.</p>
				<p>Pinned filters only follow the ranges above.</p>
			</Help>
		</h3>
		<div class="row">
			<label class="field">
				<span>Fit from</span>
				<select value={studio.inputs.fitMinHz} onchange={(event) => studio.update({ fitMinHz: Number(event.currentTarget.value) })}>
					{#each FIT_FLOORS_HZ as floor (floor)}
						<option value={floor}>{floor} Hz</option>
					{/each}
				</select>
			</label>
			<label class="field">
				<span>Fit up to</span>
				<select value={studio.inputs.fitMaxHz} onchange={(event) => studio.update({ fitMaxHz: Number(event.currentTarget.value) })}>
					{#each FIT_LIMITS_HZ as limit (limit)}
						<option value={limit}>{limit / 1000} kHz</option>
					{/each}
				</select>
			</label>
			<label class="field">
				<span>Shelves split at, Hz</span>
				<input class="number wide" inputmode="decimal" value={fitLimits.shelf_split_hz} onchange={(event) => setFitLimit('shelf_split_hz', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>Seed</span>
				<input
					class="number"
					type="number"
					min="0"
					value={studio.inputs.seed}
					onchange={(event) => studio.update({ seed: Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)) })}
				/>
			</label>
		</div>
		<div class="row">
			<label class="field">
				<span>Peaks use Q from</span>
				<input class="number" inputmode="decimal" aria-label="Lowest peak Q" value={fitLimits.peak_q_min} onchange={(event) => setFitLimit('peak_q_min', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>to</span>
				<input class="number" inputmode="decimal" aria-label="Highest peak Q" value={fitLimits.peak_q_max} onchange={(event) => setFitLimit('peak_q_max', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>Shelves use Q from</span>
				<input class="number" inputmode="decimal" aria-label="Lowest shelf Q" value={fitLimits.shelf_q_min} onchange={(event) => setFitLimit('shelf_q_min', event.currentTarget.value)} />
			</label>
			<label class="field">
				<span>to</span>
				<input class="number" inputmode="decimal" aria-label="Highest shelf Q" value={fitLimits.shelf_q_max} onchange={(event) => setFitLimit('shelf_q_max', event.currentTarget.value)} />
			</label>
		</div>
		<Planned title="Target builder" detail="Start from any target and adjust the bass shelf, tilt and ear gain." when="Milestone 3" />
		<Planned title="Weighting curve" detail="Make some frequencies count more in the fit." when="Planned" />
	</section>

	<div class="files">
		<label class="upload">
			Upload a preset JSON
			<input type="file" accept=".json,application/json" onchange={(event) => [...(event.currentTarget.files ?? [])].forEach((file) => setup.uploadProfile(file))} />
		</label>
		{#if profile}<button onclick={download}>Save as JSON</button>{/if}
	</div>
</div>

<style>
	.parameters {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-size: var(--text-detail);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-secondary);
	}
	/* Labels on top, so the controls in a row line up at the bottom. */
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 10px;
		align-items: flex-end;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--text-detail);
		color: var(--text-secondary);
	}
	.row input,
	.row select {
		height: 30px;
		box-sizing: border-box;
		font-size: var(--text-body);
	}
	.number {
		width: 5em;
	}
	.number.wide {
		width: 7em;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		font-size: var(--text-body);
	}
	.ranges {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: var(--text-detail);
	}
	/* Same columns as RangeInput, so the headings sit over the inputs. */
	.columns {
		display: grid;
		grid-template-columns: 2.6em 5.8em repeat(3, minmax(0, 1fr));
		gap: 4px;
		color: var(--muted);
		font-size: var(--text-small);
	}
	.note {
		margin: 0;
		font-size: var(--text-detail);
		color: var(--muted);
	}
	.files {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		font-size: var(--text-detail);
	}
	.upload {
		position: relative;
		color: var(--after);
		cursor: pointer;
		text-decoration: underline;
	}
	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.files button {
		font-size: var(--text-detail);
		padding: 3px 8px;
	}
</style>
