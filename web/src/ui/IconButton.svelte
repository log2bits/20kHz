<script lang="ts">
	// A square button holding one icon, as tall as every other control.
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	let {
		icon,
		label,
		pressed,
		disabled = false,
		title = label,
		element = $bindable(null),
		onclick,
	}: {
		icon: IconName;
		label: string;
		/** Set for buttons that stay on, like a pin. */
		pressed?: boolean;
		disabled?: boolean;
		title?: string;
		element?: HTMLButtonElement | null;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<button bind:this={element} class="icon-button" aria-label={label} aria-pressed={pressed} {title} {disabled} {onclick}><Icon name={icon} /></button>

<style>
	.icon-button {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--row);
		padding: 0;
		color: var(--muted);
	}
	.icon-button:hover:not(:disabled) {
		color: var(--text);
	}
	.icon-button[aria-pressed='true'] {
		border-color: var(--selected-border);
		background: var(--selected);
		color: var(--accent);
	}
</style>
