<script lang="ts">
	// A question in the dock that changes what's on screen, with its answers as buttons.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { DeviceIconName } from './icons';

	let { icon, heading, children, actions }: { icon: DeviceIconName; heading: string; children: Snippet; actions: Snippet } = $props();
</script>

<div class="prompt" role="status">
	<div class="heading"><Icon name={icon} device size={20} />{heading}</div>
	<p>{@render children()}</p>
	<div class="actions">{@render actions()}</div>
</div>

<style>
	.prompt {
		margin: 14px 14px 4px;
		padding: 12px 14px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		font-size: var(--size-body);
		line-height: 1.45;
	}
	.heading {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}
	p {
		margin: 4px 0 0;
		color: var(--text-quiet);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: 10px;
	}
</style>
