<script lang="ts">
	import WarningIcon from './WarningIcon.svelte';
	import type { DfStatus } from '../lib/database.svelte';

	/** A check for a verified DF, the guesser's sureness for a guessed one, or a warning when there's none. */
	let { status }: { status: DfStatus } = $props();
</script>

{#if status.kind === 'verified'}
	<span class="verified" title={status.text} role="img" aria-label={status.text}>
		<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>
	</span>
{:else if status.kind === 'guessed'}
	<span class="guessed" title={status.text} role="img" aria-label={status.text}>{status.label}</span>
{:else}
	<WarningIcon text={status.text} />
{/if}

<style>
	.verified {
		display: inline-flex;
		flex: none;
		color: var(--series-1);
		cursor: help;
	}
	svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.guessed {
		flex: none;
		padding: 0 4px;
		border: 1px solid var(--border);
		border-radius: 4px;
		font-size: 10px;
		line-height: 14px;
		color: var(--muted);
		white-space: nowrap;
		cursor: help;
	}
</style>
