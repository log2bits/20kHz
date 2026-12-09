<script lang="ts" generics="Value extends string">
	// A row of choices where one is on. A hint marks the choice a curve's fingerprint picks, and
	// says how sure on hover.
	import { slidingHighlight } from './slidingHighlight';
	import Icon from './Icon.svelte';
	let {
		value,
		choices,
		label,
		onchange,
		disabled = false,
	}: { value: Value; choices: { value: Value; label: string; hint?: string }[]; label: string; onchange: (value: Value) => void; disabled?: boolean } = $props();
</script>

<div class="segmented" role="radiogroup" aria-label={label} use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button role="radio" {disabled} aria-checked={choice.value === value} class:on={choice.value === value} onclick={() => onchange(choice.value)}>{choice.label}{#if choice.hint}<span class="hint" title={choice.hint}><Icon name="fingerprint" size={13} /></span>{/if}</button>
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
	.hint {
		display: inline-flex;
		margin-left: 0.35em;
		vertical-align: -2px;
		color: var(--accent);
	}
</style>
