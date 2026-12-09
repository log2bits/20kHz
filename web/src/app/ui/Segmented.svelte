<script lang="ts" generics="Value extends string">
	// A row of choices where one is on. A choice's note follows its label, quieter, like a chance.
	import { slidingHighlight } from './slidingHighlight';
	let {
		value,
		choices,
		label,
		onchange,
		disabled = false,
	}: { value: Value; choices: { value: Value; label: string; note?: string }[]; label: string; onchange: (value: Value) => void; disabled?: boolean } = $props();
</script>

<div class="segmented" role="radiogroup" aria-label={label} use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button role="radio" {disabled} aria-checked={choice.value === value} class:on={choice.value === value} onclick={() => onchange(choice.value)}>{choice.label}{#if choice.note}<span class="note numbers">{choice.note}</span>{/if}</button>
	{/each}
</div>

<style>
	.segmented {
		display: flex;
		height: 26px;
		gap: 2px;
		padding: 2px;
		background: var(--field);
		border-radius: var(--radius-control);
	}
	button {
		flex: 1;
		border: 0;
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-body);
		white-space: nowrap;
	}
	button:hover:not(:disabled) {
		color: var(--text-main);
	}
	button:disabled {
		color: var(--text-off);
	}
	.on {
		color: var(--text-main);
	}
	.note {
		margin-left: 0.35em;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
