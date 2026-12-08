<script lang="ts">
	// A step's own settings in the inspector: which DF and whether to read it as a 5128, how
	// much smoothing, or the adjustments, typed in or read off a squig.link share link. Level has
	// nothing to set.
	import Select from '../ui/Select.svelte';
	import Switch from '../ui/Switch.svelte';
	import DfMark from '../ui/DfMark.svelte';
	import Field from '../ui/Field.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { smoothingLabel } from '../smoothingLabel';
	import { PSYCHOACOUSTIC } from '../../lib/curveMath';
	import { NO_COMPENSATION, SMOOTHING_CHOICES, type Library, type LibraryItem } from '../../lib/library.svelte';
	import { numberOrNull } from '../../lib/numberText';
	import { adjustmentsFromLink, type Adjustments } from '../../lib/targetAdjust';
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

	let linkProblem = $state('');

	function readLink(text: string) {
		linkProblem = '';
		if (!text) return;
		try {
			const adjustments = adjustmentsFromLink(text);
			if (adjustments) library.change(item.id, { adjust: adjustments });
			else linkProblem = 'That link has no bass, tilt, treble or ear numbers.';
		} catch {
			linkProblem = "That isn't a link.";
		}
	}
</script>

{#if step === 'df'}
	<Field label="DF">
		<Select ariaLabel="DF" value={item.df} choices={[{ value: NO_COMPENSATION, label: 'None' }, ...compensations.map((compensation) => ({ value: compensation.id, label: compensation.name }))]} onchange={(df) => library.chooseDf(item.id, df)} />
	</Field>
	<div class="check" title={conversion ? 'Reads the curve as a B&K 5128 would' : "This DF has no conversion to the 5128"}>
		<Switch label="Then read as 5128" checked={item.convert && conversion !== null} disabled={!conversion} onchange={(convert) => library.change(item.id, { convert })}>Then read as 5128</Switch>
	</div>
	{#if item.dfStatus && item.dfStatus.df === item.df}
		<p class="note"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
	{/if}
{:else if step === 'smooth'}
	<Field label="Smoothing">
		<Select
			ariaLabel="Smoothing"
			value={String(item.smoothing)}
			choices={SMOOTHING_CHOICES.map((smoothing) => ({ value: String(smoothing), label: smoothingLabel(smoothing) }))}
			onchange={(smoothing) => library.change(item.id, { smoothing: smoothing === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(smoothing) })}
		/>
	</Field>
{:else if step === 'adjust'}
	{#each ADJUSTMENTS as adjustment (adjustment.key)}
		<Field label={adjustment.label}>
			<NumberInput label={adjustment.label} unit={adjustment.unit} value={item.adjust[adjustment.key]} onchange={(text) => setAdjustment(adjustment.key, text)} />
		</Field>
	{/each}
	<Field label="From a link" title="Paste a squig.link share link to copy its bass, tilt, treble and ear settings">
		<NumberInput label="squig.link share link" kind="text" placeholder="Paste a squig.link link" value={null} onchange={readLink} />
	</Field>
	{#if linkProblem}<p class="note problem">{linkProblem}</p>{/if}
{/if}

<style>
	.check {
		padding: 3px 0;
	}
	.note {
		display: flex;
		gap: 8px;
		margin: 4px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.problem {
		color: var(--warning-text);
	}
</style>
