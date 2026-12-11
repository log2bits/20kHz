<script lang="ts">
	// The kinds of product, side by side at the top of the frame: the one shown is bright and the
	// others dim, so every kind is in view without opening anything. Picking one changes what
	// the search finds, the DF and ears curves are drawn with, and which preference bounds go on.
	import Icon from '../ui/Icon.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';

	/** Headphones first, since most people start there. */
	const ORDER: DeviceMode[] = ['headphones', 'iem', 'speakers'];
	const choices = ORDER.map((mode) => DEVICE_MODE_CHOICES.find((choice) => choice.value === mode)!);

	let { onswitch, dimmed = false }: { onswitch: (mode: DeviceMode) => void; dimmed?: boolean } = $props();
</script>

<div class="kind-tabs" class:dimmed role="tablist" aria-label="Kind of product">
	{#each choices as choice (choice.value)}
		<button role="tab" aria-selected={deviceMode.current === choice.value} class:on={deviceMode.current === choice.value} title={choice.title} onclick={() => onswitch(choice.value)}>
			<Icon name={MODE_WORDS[choice.value].icon} device size={18} />
			{choice.label}
		</button>
	{/each}
</div>

<style>
	.kind-tabs {
		display: flex;
		align-items: center;
		margin-left: -9px;
	}
	button {
		height: 32px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 9px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-off);
		font-size: 15px;
		font-weight: 600;
		white-space: nowrap;
	}
	button:hover {
		color: var(--text-quiet);
	}
	.on,
	.on:hover {
		color: var(--text-main);
	}
	.on :global(svg) {
		color: var(--accent);
	}
	/* With your gear picked, its kind is still shown but the gear is what's bright. */
	.dimmed .on {
		color: var(--text-quiet);
		font-weight: 500;
	}
	.dimmed .on :global(svg) {
		color: inherit;
	}
</style>
