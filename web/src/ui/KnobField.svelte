<script lang="ts">
	// A value with a knob beside it, inside a field box. Turn the knob or type in the box.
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
	<span class="knob"><Knob {...knob} size={KNOB_SIZE} label="Turn {label}" /></span>
	<input class="number" value={text} inputmode="decimal" aria-label={label} disabled={knob.disabled} onchange={(event) => onedit(event.currentTarget.value)} />
	{#snippet after()}{#if unit}<span class="unit">{unit}</span>{/if}{/snippet}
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
