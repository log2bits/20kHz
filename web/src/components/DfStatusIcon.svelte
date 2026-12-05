<script lang="ts">
	import WarningIcon from './WarningIcon.svelte';
	import type { DfStatus } from '../lib/database.svelte';

	/** A check for a verified DF, or a warning when there's none. A guessed DF shows nothing. */
	let { status }: { status: DfStatus } = $props();
</script>

{#if status.kind === 'verified'}
	<span class="verified" title={status.text} role="img" aria-label={status.text}>
		<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>
	</span>
{:else if status.kind === 'unknown'}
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
</style>
