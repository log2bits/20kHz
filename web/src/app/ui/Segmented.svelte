<script lang="ts" generics="Value extends string">
	// A row of choices where one is on. A choice's hint shows on hover.
	import { slidingHighlight } from './slidingHighlight';
	let {
		value,
		choices,
		label,
		onchange,
		disabled = false,
	}: { value: Value; choices: { value: Value; label: string; hint?: string }[]; label: string; onchange: (value: Value) => void; disabled?: boolean } = $props();
</script>

<div class="segmented pills" role="radiogroup" aria-label={label} use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button class="pill" role="radio" {disabled} aria-checked={choice.value === value} class:on={choice.value === value} title={choice.hint} onclick={() => onchange(choice.value)}>{choice.label}</button>
	{/each}
</div>

<style>
	.pill:disabled {
		color: var(--text-off);
	}
</style>
