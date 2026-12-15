<script lang="ts">
	// A question that floats in the middle of the screen and waits for an answer. Escape picks
	// `oncancel`, the answer that leaves things as they are. Its body is a stack of the kit's
	// pieces, a gap apart, and its answers sit at the end of the last row, the main one last.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	/** Wide enough for a field's name and a control beside it. */
	const DIALOG_WIDTH = 400;

	let {
		icon,
		heading,
		aside,
		width = DIALOG_WIDTH,
		element = $bindable(null),
		oncancel,
		onkeydown,
		children,
		actions,
	}: { icon: IconName; heading: string; aside?: Snippet; width?: number; element?: HTMLDialogElement | null; oncancel: () => void; onkeydown?: (event: KeyboardEvent) => void; children: Snippet; actions: Snippet } = $props();

	function open(dialog: HTMLDialogElement) {
		dialog.showModal();
	}

	function cancel(event: Event) {
		event.preventDefault();
		oncancel();
	}
</script>

<dialog bind:this={element} tabindex="-1" class="panel floating" use:open oncancel={cancel} {onkeydown} aria-label={heading} style:--dialog-width="{width}px">
	<div class="title-row"><Icon name={icon} size={16} /><span class="label">{heading}</span>{#if aside}<span class="aside end">{@render aside()}</span>{/if}</div>
	<div class="stack">{@render children()}</div>
	<div class="inline actions">{@render actions()}</div>
</dialog>

<style>
	dialog {
		width: min(var(--dialog-width), calc(100vw - 4 * var(--margin)));
		border: 0;
	}
	dialog:focus {
		outline: none;
	}
	dialog:not([open]) {
		display: none;
	}
	dialog::backdrop {
		background: var(--backdrop);
	}
	.title-row {
		gap: var(--icon-gap);
	}
	.label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.actions {
		flex-wrap: wrap;
		justify-content: flex-end;
	}
</style>
