<script lang="ts">
	// One filter's frequency, gain and Q, each a knob with its value beside it. The graph's
	// popover stacks them with labels. The filter table lays them out under column headings.
	import KnobField from '../ui/KnobField.svelte';
	import { editFilter, frequencyText, gainKnobRange, gainLimits, gainText, isFixed, limitsOf, qText, Q_KNOB_RANGE, turnFilter, type FilterField } from '../lib/filterKnobs';
	import { FREQUENCY_RANGE } from '../lib/plot';
	import type { Studio } from '../lib/studio.svelte';
	import type { Filter, Slot } from '../lib/types';

	let { studio, slot, filter, limits, showLabels = true }: { studio: Studio; slot: number; filter: Filter; limits: Slot; showLabels?: boolean } = $props();

	const knobs = $derived([
		{ field: 'frequency' as FilterField, label: 'Freq', unit: 'Hz', value: filter.frequency, range: FREQUENCY_RANGE, limits: limitsOf(limits.fc), log: true, bipolar: false, disabled: isFixed(limits.fc), text: frequencyText(filter.frequency) },
		{ field: 'gain' as FilterField, label: 'Gain', unit: 'dB', value: filter.gain, range: gainKnobRange(limits, studio.cutsOnly), limits: gainLimits(limits, studio.cutsOnly), log: false, bipolar: true, disabled: isFixed(limits.gain), text: gainText(filter.gain) },
		{ field: 'q' as FilterField, label: 'Q', unit: '', value: filter.q, range: Q_KNOB_RANGE, limits: limitsOf(limits.q), log: true, bipolar: false, disabled: isFixed(limits.q), text: qText(filter.q) },
	]);
</script>

{#each knobs as knob (knob.field)}
	<KnobField
		label={showLabels ? knob.label : `Filter ${slot + 1} ${knob.label}`}
		showLabel={showLabels}
		unit={showLabels ? knob.unit : undefined}
		value={knob.value}
		range={knob.range}
		limits={knob.limits}
		log={knob.log}
		bipolar={knob.bipolar}
		resetTo={knob.bipolar ? 0 : undefined}
		disabled={knob.disabled}
		onturn={(value, phase) => turnFilter(studio, slot, knob.field, value, phase)}
		text={knob.text}
		onedit={(text) => editFilter(studio, slot, knob.field, text)}
	/>
{/each}
