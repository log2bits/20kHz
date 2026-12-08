<script lang="ts">
	// What the graph is drawn for, as tabs across the top of the left column. It picks the DF
	// and ears every curve is drawn with, and what the search finds.
	import Icon from '../ui/Icon.svelte';
	import { MODE_WORDS } from './modeWords';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';

	/** Headphones first, since most people start there. */
	const ORDER: DeviceMode[] = ['headphones', 'iem', 'speakers', 'raw'];
	const choices = ORDER.map((mode) => DEVICE_MODE_CHOICES.find((choice) => choice.value === mode)!);

	let { onswitch }: { onswitch: (mode: DeviceMode) => void } = $props();
</script>

<div class="mode-tabs" role="tablist" aria-label="Drawn for">
	{#each choices as choice (choice.value)}
		<button role="tab" aria-selected={deviceMode.current === choice.value} class:on={deviceMode.current === choice.value} title={choice.title} onclick={() => onswitch(choice.value)}>
			<Icon name={MODE_WORDS[choice.value].icon} device size={14} />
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
	/* Four tabs share the column, each as wide as its words need plus an even share of the rest. */
	button {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		padding: 0 var(--space-2);
		white-space: nowrap;
		border: 0;
		border-bottom: 2px solid transparent;
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-small);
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
