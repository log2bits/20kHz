<script lang="ts">
	// Everything that limits the EQ, all editable: how many filters of which types, the range
	// every filter can take, how they're shaped, what the software does with volume, and the
	// span the fit runs over. A software preset fills most of it in.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Popover from '../ui/Popover.svelte';
	import { numberOrNull } from '../../lib/numberText';
	import { FREQUENCY_RANGE } from '../../lib/plot';
	import { rangeMax, rangeMin, sameSlot } from '../../lib/profileEdit';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../../lib/request';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { FitLimits, SlotType, ValueRange } from '../../lib/types';

	let { studio, setup, anchor, open = $bindable(false) }: { studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();

	const MAX_FILTERS = 31;
	const WIDTH = 400;
	const TYPE_LIMITS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];
	type RangeField = 'fc' | 'gain' | 'q';
	const RANGES: { field: RangeField; label: string; unit: string }[] = [
		{ field: 'fc', label: 'Frequency', unit: 'Hz' },
		{ field: 'gain', label: 'Gain', unit: 'dB' },
		{ field: 'q', label: 'Q', unit: '' },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));
	const fitLimits = $derived(studio.inputs.fitLimits);
	const volumeHint = $derived.by(() => {
		if (!profile) return '';
		if (profile.volume === studio.inputs.volume) return 'The software handles the volume itself.';
		return VOLUME_HINTS[studio.inputs.volume][profile.preamp ? 'preamp' : 'none'];
	});

	/** The shared range, or the span of them all when the filters differ. */
	function rangeOf(field: RangeField): ValueRange {
		if (allSame) return slots[0][field];
		return [Math.min(...slots.map((slot) => rangeMin(slot[field]))), Math.max(...slots.map((slot) => rangeMax(slot[field])))];
	}

	/** A range end typed in. A step of 0 or blank means any value between the ends. */
	function setRangePart(field: RangeField, part: 0 | 1 | 2, text: string) {
		const range = rangeOf(field);
		if (!Array.isArray(range)) return;
		const value = numberOrNull(text);
		if (part < 2 && value === null) return;
		const next = [range[0], range[1], range[2] ?? 0];
		next[part] = value ?? 0;
		setup.setEveryRange(field, next[2] > 0 ? next : next.slice(0, 2));
	}

	/** Empty means no limit. */
	function setTypeLimit(type: SlotType, text: string) {
		const value = numberOrNull(text);
		studio.update({ typeLimits: { ...studio.inputs.typeLimits, [type]: value === null ? null : Math.max(0, Math.floor(value)) } });
	}

	function setFitLimit(key: keyof FitLimits, text: string) {
		const value = numberOrNull(text);
		if (value !== null && value > 0) studio.update({ fitLimits: { ...fitLimits, [key]: value } });
	}

	/** Typed ends stay inside what can be heard and can't cross each other. */
	function setFitEnd(end: 'fitMinHz' | 'fitMaxHz', text: string) {
		const value = numberOrNull(text);
		if (value === null) return;
		const [lowest, highest] = FREQUENCY_RANGE;
		const { fitMinHz, fitMaxHz } = studio.inputs;
		const clamped = end === 'fitMinHz' ? Math.max(lowest, Math.min(value, fitMaxHz)) : Math.min(highest, Math.max(value, fitMinHz));
		if (clamped !== (end === 'fitMinHz' ? fitMinHz : fitMaxHz)) studio.update({ [end]: clamped });
	}

	function setSampleRate(text: string) {
		const rate = numberOrNull(text);
		if (rate !== null && rate > 0) setup.editDevice({ sample_rate: rate });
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

	let fileInput = $state<HTMLInputElement | null>(null);
</script>

<Popover bind:open {anchor} label="Software settings" width={WIDTH}>
	<div class="settings">
		<div class="title">Software settings</div>
		{#if profile}
			<h4>Filters</h4>
			<Field label="Most filters" title="Up to {MAX_FILTERS}">
				<NumberInput label="Most filters" value={slots.length} onchange={(text) => setup.setFilterCount(Number(text))} />
			</Field>
			<div class="three">
				{#each TYPE_LIMITS as { type, label } (type)}
					<label class="stacked">
						<span>{label}</span>
						<NumberInput {label} placeholder="any" value={studio.inputs.typeLimits[type]} onchange={(text) => setTypeLimit(type, text)} />
					</label>
				{/each}
			</div>

			{#if slots.length > 0}
				<h4>Every filter's range</h4>
				<div class="ranges">
					<span></span><span class="heading">Lowest</span><span class="heading">Highest</span><span class="heading">Step</span>
					{#each RANGES as { field, label, unit } (field)}
						{@const range = rangeOf(field)}
						<span class="label">{label}</span>
						{#if Array.isArray(range)}
							<NumberInput label="{label} lowest" {unit} value={range[0]} onchange={(text) => setRangePart(field, 0, text)} />
							<NumberInput label="{label} highest" {unit} value={range[1]} onchange={(text) => setRangePart(field, 1, text)} />
							<NumberInput label="{label} step" placeholder="any" value={range[2] ?? null} onchange={(text) => setRangePart(field, 2, text)} />
						{:else}
							<span class="fixed">{range.values.length} set values, from {rangeMin(range)} to {rangeMax(range)}</span>
						{/if}
					{/each}
				</div>
				{#if !allSame}<p class="note">The filters differ, so these show the span of them all. A change sets every filter.</p>{/if}
			{/if}

			<h4>Shapes</h4>
			<div class="pair">
				<Field label="Peak Q">
					<NumberInput label="Peak Q from" value={fitLimits.peak_q_min} onchange={(text) => setFitLimit('peak_q_min', text)} />
					<span class="to">to</span>
					<NumberInput label="Peak Q to" value={fitLimits.peak_q_max} onchange={(text) => setFitLimit('peak_q_max', text)} />
				</Field>
				<Field label="Shelf Q">
					<NumberInput label="Shelf Q from" value={fitLimits.shelf_q_min} onchange={(text) => setFitLimit('shelf_q_min', text)} />
					<span class="to">to</span>
					<NumberInput label="Shelf Q to" value={fitLimits.shelf_q_max} onchange={(text) => setFitLimit('shelf_q_max', text)} />
				</Field>
			</div>
			<Field label="Shelves at" title="Low shelves go below this frequency and high shelves above it">
				<NumberInput label="Shelves split at" unit="Hz" value={fitLimits.shelf_split_hz} onchange={(text) => setFitLimit('shelf_split_hz', text)} />
			</Field>

			<h4>Volume</h4>
			<Field label="Volume">
				<select aria-label="Volume" value={studio.inputs.volume} onchange={(event) => studio.update({ volume: event.currentTarget.value as AppVolume })}>
					{#each Object.entries(VOLUME_LABELS) as [value, label] (value)}<option {value}>{label}</option>{/each}
				</select>
			</Field>
			<Field label="Preamp">
				<label class="check"><input type="checkbox" checked={profile.preamp} onchange={(event) => setup.editDevice({ preamp: event.currentTarget.checked })} />The software has one</label>
			</Field>
			<Field label="Most boost" title="The highest the whole EQ may go. Empty is no limit.">
				<NumberInput label="Most boost" unit="dB" placeholder="any" value={profile.max_boost ?? null} onchange={(text) => setup.editDevice({ max_boost: numberOrNull(text) ?? undefined })} />
			</Field>
			<Field label="Sample rate">
				<NumberInput label="Sample rate" unit="Hz" value={profile.sample_rate} onchange={setSampleRate} />
			</Field>
			{#if volumeHint}<p class="note">{volumeHint}</p>{/if}

			<h4>Fit</h4>
			<Field label="Fit from">
				<NumberInput label="Fit from" unit="Hz" value={studio.inputs.fitMinHz} onchange={(text) => setFitEnd('fitMinHz', text)} />
				<span class="to">to</span>
				<NumberInput label="Fit up to" unit="Hz" value={studio.inputs.fitMaxHz} onchange={(text) => setFitEnd('fitMaxHz', text)} />
			</Field>
			<Field label="Seed" title="The same inputs and seed always give the same EQ. Re-solve picks a new one.">
				<NumberInput label="Seed" value={studio.inputs.seed} onchange={(text) => studio.update({ seed: Math.max(0, Math.floor(numberOrNull(text) ?? 0)) })} />
			</Field>
		{:else}
			<p class="note">Pick EQ software first.</p>
		{/if}
		<div class="actions">
			<button class="text-button" onclick={() => fileInput?.click()}><Icon name="upload" size={14} />Load JSON</button>
			<button class="text-button" disabled={!profile} onclick={download}><Icon name="download" size={14} />Save JSON</button>
		</div>
		<input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={(event) => [...(event.currentTarget.files ?? [])].forEach((file) => setup.uploadProfile(file))} />
	</div>
</Popover>

<style>
	.settings {
		--field-label-width: 92px;
	}
	.title {
		font-weight: 600;
		margin-bottom: 2px;
	}
	h4 {
		margin: 12px 0 4px;
		padding-top: 8px;
		border-top: 1px solid var(--line-strong);
		color: var(--text-quiet);
		font-size: var(--size-small);
		font-weight: 600;
	}
	.three {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin-top: 4px;
	}
	.stacked {
		display: flex;
		flex-direction: column;
		gap: 3px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.ranges {
		display: grid;
		grid-template-columns: 76px repeat(3, minmax(0, 1fr));
		align-items: center;
		gap: 6px 8px;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
		text-align: right;
	}
	.label {
		color: var(--text-quiet);
	}
	.fixed {
		grid-column: span 3;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.to {
		flex: none;
		color: var(--text-quiet);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
	.check input {
		flex: none;
	}
	.note {
		margin: 4px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.actions {
		display: flex;
		gap: 4px;
		margin: 12px -8px 0;
		padding-top: 8px;
		border-top: 1px solid var(--line-strong);
	}
	.actions .text-button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
</style>
