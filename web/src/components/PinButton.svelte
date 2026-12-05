<script lang="ts">
	// Pins a filter where it is so the others fit around it, or lets the solver move it again.
	import type { Studio } from '../lib/studio.svelte';

	let { studio, filterSlot }: { studio: Studio; filterSlot: number } = $props();

	const pinned = $derived(studio.isLocked(filterSlot));
</script>

<button
	class="pin"
	class:on={pinned}
	aria-pressed={pinned}
	onclick={() => studio.togglePin(filterSlot)}
	aria-label="{pinned ? 'Unpin' : 'Pin'} filter {filterSlot + 1}"
	title={pinned ? 'Pinned. The others fit around it. Click to let the solver move it.' : 'Pin it here and fit the others around it'}
>
	<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2h4l-.5 4 2.5 2.5H4L6.5 6zM8 8.5V14" /></svg>
</button>

<style>
	.pin {
		flex: none;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--faint);
	}
	.pin:hover:not(:disabled) {
		color: var(--text);
		background: var(--hover);
		border-color: transparent;
	}
	svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	.on {
		color: var(--locked);
	}
	.on svg {
		fill: currentColor;
	}
</style>
