<script lang="ts">
	// Shown when a query finds nothing for the current mode but finds products of another kind.
	import Icon from '../ui/Icon.svelte';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { PRODUCT_LIMIT, type OtherMatch } from './results';
	import type { DeviceIconName } from '../ui/icons';

	const MODE_WORDS: Record<DeviceMode, { noun: string; product: string; icon: DeviceIconName }> = {
		headphones: { noun: 'headphones', product: 'headphone', icon: 'headphones' },
		iem: { noun: 'in-ear', product: 'in-ear product', icon: 'inEar' },
		raw: { noun: 'raw', product: 'raw curve', icon: 'speakers' },
	};

	let { match, query, onswitch, onstay }: { match: OtherMatch; query: string; onswitch: (mode: DeviceMode) => void; onstay: () => void } = $props();
	const words = $derived(MODE_WORDS[match.mode]);
	const current = $derived(MODE_WORDS[deviceMode.current]);
	const found = $derived(`${match.count}${match.count >= PRODUCT_LIMIT ? '+' : ''} ${match.count === 1 ? words.product : `${words.product}s`}`);
</script>

<div class="prompt" role="status">
	<div class="heading"><Icon name={words.icon} device size={20} />Looking for {words.noun}?</div>
	<p>
		{deviceMode.current === 'raw' ? 'Raw uses your own files' : `No ${current.noun} match "${query}"`}, but {found}
		{match.count === 1 ? 'does' : 'do'}. Switching changes the targets, DF curves and preference bounds too.
	</p>
	<div class="actions">
		<button class="main-button" onclick={() => onswitch(match.mode)}>Switch to {words.noun}</button>
		<button class="text-button" onclick={onstay}>Stay on {current.noun}</button>
	</div>
</div>

<style>
	.prompt {
		margin: 14px 14px 4px;
		padding: 12px 14px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		font-size: 13.5px;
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
		gap: 4px;
		margin-top: 10px;
	}
</style>
