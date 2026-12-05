<script lang="ts">
	import InlineField from './InlineField.svelte';

	let {
		label,
		value,
		placeholder,
		invalid = false,
		mono = false,
		ariaLabel = label,
		onchange,
	}: {
		label?: string;
		value: string;
		placeholder?: string;
		invalid?: boolean;
		mono?: boolean;
		ariaLabel?: string;
		onchange: (text: string) => void;
	} = $props();
</script>

<InlineField {label} {invalid}>
	<input class:mono {value} {placeholder} aria-label={ariaLabel} spellcheck="false" autocomplete="off" onchange={(event) => onchange(event.currentTarget.value)} />
</InlineField>
