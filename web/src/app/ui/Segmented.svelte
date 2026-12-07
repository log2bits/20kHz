<script lang="ts" generics="Value extends string">
	// A row of choices where one is on.
	import { slidingHighlight } from './slidingHighlight';
	let {
		value,
		choices,
		label,
		onchange,
		disabled = false,
	}: { value: Value; choices: { value: Value; label: string }[]; label: string; onchange: (value: Value) => void; disabled?: boolean } = $props();
</script>

<div class="segmented" role="radiogroup" aria-label={label} use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button role="radio" {disabled} aria-checked={choice.value === value} class:on={choice.value === value} onclick={() => onchange(choice.value)}>{choice.label}</button>
	{/each}
</div>

<style>
	.segmented {
		display: flex;
		height: 26px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
		overflow: hidden;
		--highlight-radius: 0;
	}
	button {
		flex: 1;
		border: 0;
		border-right: 1px solid var(--line-strong);
		background: none;
		color: var(--text-quiet);
		font-size: 13px;
		white-space: nowrap;
	}
	button:last-child {
		border-right: 0;
	}
	button:hover:not(:disabled) {
		color: var(--text-main);
	}
	button:disabled {
		color: var(--text-off);
	}
	.on {
		color: var(--accent);
	}
</style>
