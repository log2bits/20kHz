<script lang="ts">
	// What the graph is drawn for. It picks the DF and ears every curve is drawn with, and what
	// the search finds.
	import Icon from '../ui/Icon.svelte';
	import { slidingHighlight } from '../ui/slidingHighlight';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import type { DeviceIconName } from '../ui/icons';

	const MODE_ICONS: Record<DeviceMode, DeviceIconName> = { headphones: 'headphones', iem: 'inEar', raw: 'speakers' };
	/** Headphones first, since most people start there. */
	const ORDER: DeviceMode[] = ['headphones', 'iem', 'raw'];
	const choices = ORDER.map((mode) => DEVICE_MODE_CHOICES.find((choice) => choice.value === mode)!);

	let { onswitch }: { onswitch: (mode: DeviceMode) => void } = $props();
</script>

<div class="mode-switch" role="radiogroup" aria-label="Drawn for" use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button
			role="radio"
			aria-checked={deviceMode.current === choice.value}
			class:on={deviceMode.current === choice.value}
			title={choice.title}
			onclick={() => onswitch(choice.value)}
		>
			<Icon name={MODE_ICONS[choice.value]} device size={16} />
			{choice.label}
		</button>
	{/each}
</div>

<style>
	.mode-switch {
		display: flex;
		gap: 2px;
		padding: 2px;
		background: var(--surface-0);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		--highlight-radius: 4px;
	}
	button {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 10px;
		border: 0;
		border-radius: 4px;
		background: none;
		color: var(--text-quiet);
		font-size: 13px;
	}
	button:hover {
		color: var(--text-main);
	}
	.on {
		color: var(--accent);
		font-weight: 600;
	}
</style>
