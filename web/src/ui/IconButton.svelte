<script lang="ts">
	// One icon with no box around it, as tall as every other control. Hover brightens it and a
	// pressed one, like a pin, turns the accent color.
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
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.icon-button:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	.icon-button:focus-visible {
		border-color: var(--focus-border);
	}
	.icon-button[aria-pressed='true'] {
		color: var(--accent);
	}
</style>
