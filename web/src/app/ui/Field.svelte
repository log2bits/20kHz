<script lang="ts">
	// One setting in a panel or popover: its name on the left and its control on the right. An
	// (i) after the name can say more about it. An on/off Switch sits at the row's end, where
	// every other control ends.
	import type { Snippet } from 'svelte';

	let { label, title, info, children }: { label: string; title?: string; info?: Snippet; children: Snippet } = $props();
</script>

<div class="field" {title}>
	<span class="name"><span class="label">{label}</span>{#if info}{@render info()}{/if}</span>
	<div class="setting">{@render children()}</div>
</div>

<style>
	.field {
		display: grid;
		grid-template-columns: var(--field-label-width) minmax(0, 1fr);
		align-items: center;
		column-gap: var(--icon-gap);
		min-height: var(--control);
	}
	.name {
		display: flex;
		align-items: center;
		gap: var(--gap);
		min-width: 0;
		padding-left: var(--inset);
	}
	.label {
		color: var(--text-quiet);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.setting {
		display: flex;
		align-items: center;
		gap: var(--gap);
		min-width: 0;
	}
	.setting:has(> :global(.switch)) {
		justify-content: flex-end;
	}
	.setting > :global(*) {
		flex: 1;
		min-width: 0;
	}
	.setting > :global(.bare-icon),
	.setting > :global(.switch),
	.setting > :global(.square) {
		flex: none;
	}
</style>
