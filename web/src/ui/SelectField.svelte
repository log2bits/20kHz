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
		<button><selectedcontent></selectedcontent><span class="chevron" aria-hidden="true"></span></button>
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
	/* A thin chevron rather than the browser's solid triangle. It flips while the list is open. */
	.chevron {
		flex: none;
		width: 6px;
		height: 6px;
		margin: 0 2px 3px auto;
		border-right: 1.5px solid var(--muted);
		border-bottom: 1.5px solid var(--muted);
		transform: rotate(45deg);
	}
	select:global(:open) .chevron {
		margin-bottom: -3px;
		transform: rotate(225deg);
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
