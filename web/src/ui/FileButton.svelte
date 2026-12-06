<script lang="ts">
	// A button that opens the file picker. With an icon it's drawn like an icon button, with the
	// label as its name and tooltip.
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	let {
		label,
		accept,
		multiple = false,
		title = label,
		icon,
		onfiles,
	}: { label: string; accept: string; multiple?: boolean; title?: string; icon?: IconName; onfiles: (files: File[]) => void } = $props();

	function picked(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		if (files.length > 0) onfiles(files);
	}
</script>

<label class="file-button" class:caps={!icon} class:icon-only={icon} {title}>
	{#if icon}<Icon name={icon} />{:else}{label}{/if}
	<input type="file" {accept} {multiple} aria-label={icon ? label : undefined} onchange={picked} />
</label>

<style>
	.file-button {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		height: var(--row);
		padding: 0 10px;
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
		color: var(--text);
		white-space: nowrap;
		cursor: pointer;
	}
	.file-button:hover {
		background: var(--field-hover);
	}
	.file-button:focus-within {
		border-color: var(--focus-border);
	}
	/* The same as an icon button: no box, and brighter on hover. */
	.icon-only {
		flex: none;
		justify-content: center;
		align-self: center;
		width: var(--row);
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.icon-only:hover {
		background: transparent;
		color: var(--text);
	}
	input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
</style>
