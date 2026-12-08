<script lang="ts">
	// One setting in a panel or popover: its name on the left and its control on the right. An
	// (i) after the name can say more about it.
	import type { Snippet } from 'svelte';

	let { label, title, info, children }: { label: string; title?: string; info?: Snippet; children: Snippet } = $props();
</script>

<div class="field" {title}>
	<span class="name"><span class="label">{label}</span>{#if info}{@render info()}{/if}</span>
	<div class="control">{@render children()}</div>
</div>

<style>
	.field {
		display: grid;
		grid-template-columns: var(--field-label-width, 84px) minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		min-height: 32px;
	}
	.name {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
	}
	.label {
		color: var(--text-quiet);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.control {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.control > :global(*) {
		flex: 1;
		min-width: 0;
	}
	.control > :global(.bare-icon),
	.control > :global(.switch) {
		flex: none;
	}
</style>
