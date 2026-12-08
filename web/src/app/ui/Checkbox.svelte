<script lang="ts">
	// A checkbox drawn by the app, with the browser's own box turned off so it matches the
	// dropdowns and switches everywhere. It's still a real checkbox for keys and screen readers.
	import type { Snippet } from 'svelte';

	let {
		checked,
		disabled = false,
		onchange,
		children,
	}: { checked: boolean; disabled?: boolean; onchange: (checked: boolean) => void; children: Snippet } = $props();
</script>

<label class="checkbox" class:disabled>
	<input type="checkbox" {checked} {disabled} onchange={(event) => onchange(event.currentTarget.checked)} />
	<svg class="tick" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2 4.1 7.2 8 2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
	<span>{@render children()}</span>
</label>

<style>
	.checkbox {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		white-space: nowrap;
		cursor: pointer;
	}
	input {
		appearance: none;
		flex: none;
		width: 16px;
		height: 16px;
		margin: 0;
		background: var(--field);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
		cursor: inherit;
	}
	.checkbox:hover input:not(:disabled) {
		border-color: var(--text-quiet);
	}
	input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.checkbox:hover input:checked:not(:disabled) {
		border-color: var(--accent);
	}
	input:focus-visible {
		outline: 1px solid var(--accent);
		outline-offset: 1px;
	}
	/* The tick sits over the box, which is the label's first 16 pixels. */
	.tick {
		position: absolute;
		left: 3px;
		display: none;
		color: var(--on-accent);
		pointer-events: none;
	}
	input:checked + .tick {
		display: block;
	}
	.disabled {
		cursor: default;
		opacity: 0.45;
	}
</style>
