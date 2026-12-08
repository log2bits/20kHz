<script lang="ts">
	// Shown when a query finds nothing for the current mode but finds products of another kind.
	import Prompt from '../ui/Prompt.svelte';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS } from './modeWords';
	import { PRODUCT_LIMIT, type OtherMatch } from './results';

	let { match, query, onswitch, onstay }: { match: OtherMatch; query: string; onswitch: (mode: DeviceMode) => void; onstay: () => void } = $props();
	const words = $derived(MODE_WORDS[match.mode]);
	const current = $derived(MODE_WORDS[deviceMode.current]);
	const found = $derived(`${match.count}${match.count >= PRODUCT_LIMIT ? '+' : ''} ${match.count === 1 ? words.product : `${words.product}s`}`);
</script>

<Prompt icon={words.icon} heading="Looking for {words.noun}?">
	{deviceMode.drawsRaw ? `${DEVICE_MODE_CHOICES.find((choice) => choice.value === deviceMode.current)?.label} doesn't search the database` : `No ${current.noun} match "${query}"`}, but {found}
	{match.count === 1 ? 'does' : 'do'}. Switching changes the targets, DF curves and preference bounds too.
	{#snippet actions()}
		<button class="main-button" onclick={() => onswitch(match.mode)}>Switch to {words.noun}</button>
		<button class="text-button" onclick={onstay}>Stay on {current.noun}</button>
	{/snippet}
</Prompt>
