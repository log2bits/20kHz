<script lang="ts">
	// A step's own settings in the inspector: which DF and whether to read it as a 5128, how
	// much smoothing, or the adjustments. Level has nothing to set.
	import DfMark from '../ui/DfMark.svelte';
	import Field from '../ui/Field.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { smoothingLabel } from '../smoothingLabel';
	import { PSYCHOACOUSTIC } from '../../lib/curveMath';
	import { NO_COMPENSATION, SMOOTHING_CHOICES, type Library, type LibraryItem } from '../../lib/library.svelte';
	import { numberOrNull } from '../../lib/numberText';
	import type { Adjustments } from '../../lib/targetAdjust';
	import type { NamedCurve } from '../../lib/types';
	import type { StepKind } from './projectGraph';

	let { step, item, library, compensations }: { step: StepKind; item: LibraryItem; library: Library; compensations: NamedCurve[] } = $props();

	const ADJUSTMENTS: { key: keyof Adjustments; label: string; unit: string }[] = [
		{ key: 'bass', label: 'Bass', unit: 'dB' },
		{ key: 'tilt', label: 'Tilt', unit: 'dB/oct' },
		{ key: 'treble', label: 'Treble', unit: 'dB' },
		{ key: 'ear', label: 'Ear gain', unit: 'dB' },
	];

	const conversion = $derived(library.conversionOf(item));

	function setAdjustment(key: keyof Adjustments, text: string) {
		const value = numberOrNull(text);
		if (value !== null) library.change(item.id, { adjust: { ...item.adjust, [key]: value } });
	}
</script>

{#if step === 'df'}
	<Field label="DF">
		<select aria-label="DF" value={item.df} onchange={(event) => library.chooseDf(item.id, event.currentTarget.value)}>
			<option value={NO_COMPENSATION}>None</option>
			{#each compensations as compensation (compensation.id)}<option value={compensation.id}>{compensation.name}</option>{/each}
		</select>
	</Field>
	<label class="check" title={conversion ? 'Reads the curve as a B&K 5128 would' : "This DF has no conversion to the 5128"}>
		<input type="checkbox" checked={item.convert && conversion !== null} disabled={!conversion} onchange={(event) => library.change(item.id, { convert: event.currentTarget.checked })} />Then read as 5128
	</label>
	{#if item.dfStatus && item.dfStatus.df === item.df}
		<p class="note"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
	{/if}
{:else if step === 'smooth'}
	<Field label="Smoothing">
		<select aria-label="Smoothing" value={String(item.smoothing)} onchange={(event) => library.change(item.id, { smoothing: event.currentTarget.value === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(event.currentTarget.value) })}>
			{#each SMOOTHING_CHOICES as smoothing (smoothing)}<option value={String(smoothing)}>{smoothingLabel(smoothing)}</option>{/each}
		</select>
	</Field>
{:else if step === 'adjust'}
	{#each ADJUSTMENTS as adjustment (adjustment.key)}
		<Field label={adjustment.label}>
			<NumberInput label={adjustment.label} unit={adjustment.unit} value={item.adjust[adjustment.key]} onchange={(text) => setAdjustment(adjustment.key, text)} />
		</Field>
	{/each}
{/if}

<style>
	.check {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
	}
	.note {
		display: flex;
		gap: 8px;
		margin: 4px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
</style>
