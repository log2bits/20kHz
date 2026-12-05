<script lang="ts" module>
	export interface Choice {
		value: string;
		label: string;
		disabled?: boolean;
	}
	export interface ChoiceGroup {
		group: string;
		choices: Choice[];
	}
</script>

<script lang="ts">
	import InlineField from './InlineField.svelte';

	let {
		label,
		value,
		choices,
		title,
		ariaLabel = label,
		onchange,
	}: {
		label?: string;
		value: string | number;
		choices: (Choice | ChoiceGroup)[];
		title?: string;
		ariaLabel?: string;
		onchange: (value: string) => void;
	} = $props();
</script>

{#snippet option(choice: Choice)}<option value={choice.value} disabled={choice.disabled}>{choice.label}</option>{/snippet}

<InlineField {label} {title}>
	<select value={String(value)} aria-label={ariaLabel} onchange={(event) => onchange(event.currentTarget.value)}>
		<button><selectedcontent></selectedcontent></button>
		{#each choices as entry, index (index)}
			{#if 'group' in entry}
				<optgroup label={entry.group}>{#each entry.choices as choice (choice.value)}{@render option(choice)}{/each}</optgroup>
			{:else}
				{@render option(entry)}
			{/if}
		{/each}
	</select>
</InlineField>

<style>
	/* A long pick ends in an ellipsis before the arrow, instead of running under it. */
	select > button {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: none;
		background: transparent;
		font-size: inherit;
		letter-spacing: normal;
		text-transform: none;
	}
	selectedcontent {
		display: block;
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
