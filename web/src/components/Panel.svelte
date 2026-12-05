<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A card in the side column. The swatch matches the panel's curve on the graph. */
	let {
		title,
		swatch,
		dashed = false,
		help,
		children,
	}: { title: string; swatch?: string; dashed?: boolean; help?: Snippet; children: Snippet } = $props();
</script>

<section class="panel" aria-label={title}>
	<h2>
		{#if swatch}<span class="swatch" class:dashed style:--swatch={swatch}></span>{/if}
		{title}
		{#if help}{@render help()}{/if}
	</h2>
	<div class="body">{@render children()}</div>
</section>

<style>
	.panel {
		background: var(--panel);
		border: 1px solid var(--grid);
		border-radius: var(--radius);
		min-width: 0;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--grid);
	}
	.swatch {
		width: 18px;
		height: 0;
		border-top: 3px solid var(--swatch);
	}
	.swatch.dashed {
		border-top-style: dashed;
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 14px;
	}
</style>
