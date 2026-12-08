<script lang="ts">
	// What the graph is drawn for, as tabs across the top of the left column. It picks the DF
	// and ears every curve is drawn with, and what the search finds.
	import Icon from '../ui/Icon.svelte';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import type { DeviceIconName } from '../ui/icons';

	const MODE_ICONS: Record<DeviceMode, DeviceIconName> = { headphones: 'headphones', iem: 'inEar', raw: 'speakers' };
	/** Headphones first, since most people start there. */
	const ORDER: DeviceMode[] = ['headphones', 'iem', 'raw'];
	const choices = ORDER.map((mode) => DEVICE_MODE_CHOICES.find((choice) => choice.value === mode)!);

	let { onswitch }: { onswitch: (mode: DeviceMode) => void } = $props();
</script>

<div class="mode-tabs" role="tablist" aria-label="Drawn for">
	{#each choices as choice (choice.value)}
		<button role="tab" aria-selected={deviceMode.current === choice.value} class:on={deviceMode.current === choice.value} title={choice.title} onclick={() => onswitch(choice.value)}>
			<Icon name={MODE_ICONS[choice.value]} device size={16} />
			{choice.label}
		</button>
	{/each}
</div>

<style>
	.mode-tabs {
		flex: none;
		display: flex;
		height: calc(var(--tabs-gap) + var(--tabs-height));
		padding: var(--tabs-gap) 8px 0;
	}
	button {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		border: 0;
		border-bottom: 2px solid transparent;
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-body);
	}
	button:hover {
		color: var(--text-main);
	}
	.on,
	.on:hover {
		color: var(--text-main);
		border-bottom-color: var(--accent);
	}
</style>
