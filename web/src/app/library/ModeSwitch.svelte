<script lang="ts">
	// What you're listening on. It changes the whole app, so it's big and first in the dock.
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

<div class="mode-switch" role="radiogroup" aria-label="What you're listening on" use:slidingHighlight>
	{#each choices as choice (choice.value)}
		<button
			role="radio"
			aria-checked={deviceMode.current === choice.value}
			class:on={deviceMode.current === choice.value}
			title={choice.title}
			onclick={() => onswitch(choice.value)}
		>
			<Icon name={MODE_ICONS[choice.value]} device size={20} />
			{choice.label}
		</button>
	{/each}
</div>

<style>
	.mode-switch {
		display: flex;
		gap: 3px;
		padding: 3px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		--highlight-radius: 4px;
	}
	button {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		height: 52px;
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
