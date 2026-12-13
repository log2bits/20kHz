<script lang="ts">
	// An (i) beside a setting that opens a popover saying what it means.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';

	let { title, width = 340, children }: { title: string; width?: number; children: Snippet } = $props();

	let button = $state<HTMLButtonElement | null>(null);
	let open = $state(false);
</script>

<button bind:this={button} class="bare-icon info" class:open aria-label="About {title.toLowerCase()}" onclick={() => (open = !open)}><Icon name="info" size={14} /></button>

<Popover bind:open anchor={button} label={title} {title} {width}>
	<div class="note body">{@render children()}</div>
</Popover>

<style>
	.info {
		flex: none;
	}
	.open {
		color: var(--text-main);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: var(--paragraph);
	}
	.body :global(p) {
		margin: 0;
	}
	.body :global(b) {
		color: var(--text-main);
		font-weight: 500;
	}
</style>
