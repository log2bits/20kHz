<script lang="ts">
	import InlineField from './InlineField.svelte';

	let {
		label,
		value,
		unit,
		disabled = false,
		invalid = false,
		placeholder,
		title,
		ariaLabel = label,
		onchange,
	}: {
		label?: string;
		value: string | number;
		unit?: string;
		disabled?: boolean;
		invalid?: boolean;
		placeholder?: string;
		title?: string;
		ariaLabel?: string;
		/** Gets the text as typed. The caller decides what counts as a number. */
		onchange: (text: string) => void;
	} = $props();
</script>

<InlineField {label} {invalid} {title}>
	<input class="number" {value} {disabled} {placeholder} inputmode="decimal" aria-label={ariaLabel} onchange={(event) => onchange(event.currentTarget.value)} />
	{#snippet after()}{#if unit}<span class="unit">{unit}</span>{/if}{/snippet}
</InlineField>

<style>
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
