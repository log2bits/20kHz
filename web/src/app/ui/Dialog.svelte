<script lang="ts">
	// A question that floats in the middle of the screen and waits for an answer. Escape picks
	// `oncancel`, the answer that leaves things as they are.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { DeviceIconName } from './icons';

	let { icon, heading, oncancel, children, actions }: { icon: DeviceIconName; heading: string; oncancel: () => void; children: Snippet; actions: Snippet } = $props();

	function open(dialog: HTMLDialogElement) {
		dialog.showModal();
	}

	function cancel(event: Event) {
		event.preventDefault();
		oncancel();
	}
</script>

<dialog use:open oncancel={cancel} aria-label={heading}>
	<div class="heading"><Icon name={icon} device size={20} />{heading}</div>
	<p>{@render children()}</p>
	<div class="actions">{@render actions()}</div>
</dialog>

<style>
	dialog {
		width: min(400px, calc(100vw - 32px));
		padding: 16px 18px 14px;
		background: var(--surface-1);
		color: var(--text-main);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		font-size: var(--size-body);
		line-height: 1.45;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.35);
	}
	.heading {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}
	p {
		margin: 6px 0 0;
		color: var(--text-quiet);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 4px;
		margin-top: 14px;
	}
</style>
