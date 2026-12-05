<script lang="ts">
	// A value with a knob at the end of its box. Turn the knob or type in the box. The knob sits
	// last so knobs in stacked fields line up, whatever the labels are.
	import type { ComponentProps } from 'svelte';
	import Knob from '../components/Knob.svelte';
	import InlineField from './InlineField.svelte';

	const KNOB_SIZE = 18;

	let {
		label,
		showLabel = true,
		unit,
		text,
		onedit,
		...knob
	}: Omit<ComponentProps<typeof Knob>, 'size' | 'label'> & {
		label: string;
		/** Leave the label out of the box, when a column heading says it. */
		showLabel?: boolean;
		unit?: string;
		/** The value as the box shows it. */
		text: string;
		onedit: (text: string) => void;
	} = $props();
</script>

<InlineField label={showLabel ? label : undefined}>
	<input class="number" value={text} inputmode="decimal" aria-label={label} disabled={knob.disabled} onchange={(event) => onedit(event.currentTarget.value)} />
	{#snippet after()}
		{#if unit}<span class="unit">{unit}</span>{/if}
		<span class="knob"><Knob {...knob} size={KNOB_SIZE} label="Turn {label}" /></span>
	{/snippet}
</InlineField>

<style>
	/* The knob centers in the box rather than sitting on the text baseline. */
	.knob {
		align-self: center;
		display: grid;
	}
	.number {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.unit {
		flex: none;
		color: var(--faint);
		font-size: var(--text-small);
	}
</style>
