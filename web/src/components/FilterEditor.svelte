<script lang="ts">
	// The picked filter's knobs, floating beside its handle on the graph.
	import Knob from './Knob.svelte';
	import CrossIcon from './CrossIcon.svelte';
	import FilterTypeIcon from './FilterTypeIcon.svelte';
	import { editFilter, frequencyText, gainKnobRange, gainLimits, gainText, isFixed, limitsOf, qText, Q_KNOB_RANGE, turnFilter, TYPE_LABELS, type FilterField } from '../lib/filterKnobs';
	import { FREQUENCY_RANGE } from '../lib/plot';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { SlotType } from '../lib/types';

	let { studio, setup, filterSlot }: { studio: Studio; setup: Setup; filterSlot: number } = $props();
	const slot = $derived(filterSlot);

	const KNOB_SIZE = 34;

	const filter = $derived(studio.shown?.filters[slot]);
	const limits = $derived(setup.slots[slot]);
	const typeChoices = $derived(studio.inputs.profile?.type_choices ?? []);
	const pinned = $derived(studio.isLocked(slot));

	const knobs = $derived.by(() => {
		if (!filter || !limits) return [];
		return [
			{ field: 'frequency' as FilterField, label: 'FREQ', unit: 'Hz', value: filter.frequency, range: FREQUENCY_RANGE, limits: limitsOf(limits.fc), log: true, bipolar: false, disabled: isFixed(limits.fc), text: frequencyText(filter.frequency) },
			{ field: 'gain' as FilterField, label: 'GAIN', unit: 'dB', value: filter.gain, range: gainKnobRange(limits, studio.cutsOnly), limits: gainLimits(limits, studio.cutsOnly), log: false, bipolar: true, disabled: isFixed(limits.gain), text: gainText(filter.gain) },
			{ field: 'q' as FilterField, label: 'Q', unit: '', value: filter.q, range: Q_KNOB_RANGE, limits: limitsOf(limits.q), log: true, bipolar: false, disabled: isFixed(limits.q), text: qText(filter.q) },
		];
	});
</script>

{#if filter}
	<div class="head">
		<strong>Filter {slot + 1}</strong>
		{#if typeChoices.length > 0}
			<div class="segmented" role="group" aria-label="Filter {slot + 1} type">
				{#each typeChoices as choice (choice)}
					<button aria-pressed={filter.type === choice} onclick={() => studio.setSlotType(slot, choice as SlotType)} aria-label={TYPE_LABELS[choice]} title={TYPE_LABELS[choice]}>
						<FilterTypeIcon type={choice} />
					</button>
				{/each}
			</div>
		{:else}
			<span class="type" title={TYPE_LABELS[filter.type]}><FilterTypeIcon type={filter.type} /></span>
		{/if}
		<button
			class="icon-button pin"
			class:on={pinned}
			aria-pressed={pinned}
			onclick={() => (pinned ? studio.unlock(slot) : studio.pin(slot))}
			title={pinned ? 'Pinned. The others fit around it. Click to let the solver move it.' : 'Pin it here and fit the others around it'}
			aria-label={pinned ? 'Unpin' : 'Pin'}
		>
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14" /></svg>
		</button>
		<button class="icon-button close" onclick={() => (studio.selectedSlot = null)} aria-label="Close" title="Close"><CrossIcon /></button>
	</div>
	<div class="knobs">
		{#each knobs as knob (knob.field)}
			<div class="knob">
				<span class="label">{knob.label}</span>
				<Knob
					size={KNOB_SIZE}
					label="Turn filter {slot + 1} {knob.label.toLowerCase()}"
					value={knob.value}
					range={knob.range}
					limits={knob.limits}
					log={knob.log}
					bipolar={knob.bipolar}
					resetTo={knob.bipolar ? 0 : undefined}
					disabled={knob.disabled}
					onturn={(value, phase) => turnFilter(studio, slot, knob.field, value, phase)}
				/>
				<span class="value">
					<input value={knob.text} inputmode="decimal" aria-label="Filter {slot + 1} {knob.label.toLowerCase()}" onchange={(event) => editFilter(studio, slot, knob.field, event.currentTarget.value)} />
					{#if knob.unit}<span class="unit">{knob.unit}</span>{/if}
				</span>
			</div>
		{/each}
	</div>
{/if}

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: 4px;
	}
	.head strong {
		margin-right: auto;
	}
	.segmented button {
		display: grid;
		place-items: center;
		padding: 2px 5px;
	}
	.type {
		display: grid;
		color: var(--muted);
	}
	.icon-button {
		width: 20px;
		height: 20px;
		border-color: transparent;
	}
	.pin.on {
		color: var(--locked);
	}
	.close :global(svg) {
		width: 13px;
		height: 13px;
	}
	.knobs {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 4px;
	}
	.knob {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		color: var(--text);
	}
	.label {
		font-size: var(--text-small);
		color: var(--faint);
		letter-spacing: 0.1em;
	}
	.value {
		display: flex;
		align-items: baseline;
		gap: 2px;
		padding: 0 5px;
		border-radius: var(--radius-small);
		background: var(--background);
	}
	input {
		width: 4.5em;
		padding: 1px 0;
		border: none;
		background: transparent;
		text-align: right;
		font-size: var(--text-detail);
	}
	.unit {
		color: var(--faint);
		font-size: var(--text-small);
	}
</style>
