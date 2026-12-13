<script lang="ts">
	// One group in a panel: a title row with an optional quiet aside and actions at its end,
	// then its rows, all one gap apart. The panel puts a group between sections and the gutter
	// around them (docs/ui-system.md).
	import type { Snippet } from 'svelte';

	let {
		title,
		aside,
		label,
		actions,
		children,
	}: {
		title?: string;
		/** Quiet text after the title, like a count. */
		aside?: string;
		/** Names the section for screen readers when the title doesn't. */
		label?: string;
		actions?: Snippet;
		children: Snippet;
	} = $props();
</script>

<section class="section stack" aria-label={label ?? title}>
	{#if title || actions}
		<header class="title-row">
			{#if title}<h3 class="label">{title}</h3>{/if}
			{#if aside}<span class="aside">{aside}</span>{/if}
			{#if actions}<span class="end inline">{@render actions()}</span>{/if}
		</header>
	{/if}
	{@render children()}
</section>

<style>
	h3 {
		margin: 0;
		font: inherit;
	}
	.label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
