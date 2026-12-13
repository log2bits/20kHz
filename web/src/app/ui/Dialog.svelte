<script lang="ts">
	// A question that floats in the middle of the screen and waits for an answer. Escape picks
	// `oncancel`, the answer that leaves things as they are.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	let { icon, heading, oncancel, children, actions }: { icon: IconName; heading: string; oncancel: () => void; children: Snippet; actions: Snippet } = $props();

	function open(dialog: HTMLDialogElement) {
		dialog.showModal();
	}

	function cancel(event: Event) {
		event.preventDefault();
		oncancel();
	}
</script>

<dialog class="panel floating" use:open oncancel={cancel} aria-label={heading}>
	<div class="title-row"><Icon name={icon} size={16} /><span class="label">{heading}</span></div>
	<div class="note">{@render children()}</div>
	<div class="inline actions">{@render actions()}</div>
</dialog>

<style>
	dialog {
		width: min(400px, calc(100vw - 4 * var(--margin)));
		border: 0;
	}
	dialog:not([open]) {
		display: none;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.35);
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
