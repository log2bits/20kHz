<script lang="ts">
	// One section of a docked panel, like the EQ panel's or the node inspector's: a title with an
	// optional quiet aside after it and actions on the right, then its content. A section with no
	// title is just its content. Sections stack with a hairline between them.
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

<section class="section" aria-label={label ?? title}>
	{#if title || actions}
		<header>
			{#if title}<h3 class="section-title">{title}</h3>{/if}
			{#if aside}<span class="aside">{aside}</span>{/if}
			{#if actions}<span class="actions">{@render actions()}</span>{/if}
		</header>
	{/if}
	{@render children()}
</section>

<style>
	.section {
		display: flex;
		flex-direction: column;
		padding: var(--space-5) var(--space-6) 14px;
		border-bottom: 1px solid var(--line-soft);
	}
	.section:last-child {
		border-bottom: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 22px;
		margin-bottom: var(--space-3);
	}
	.aside {
		color: var(--text-quiet);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
	}
</style>
