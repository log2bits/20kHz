<script lang="ts">
	// A small "?" button that opens an explanation in a floating card, so the panels can stay
	// short and newcomers can still find out what a setting does.
	import type { Snippet } from 'svelte';
	import FloatingPanel from './FloatingPanel.svelte';

	let { title, children }: { title: string; children: Snippet } = $props();

	const HELP_WIDTH_PX = 320;
	const uid = $props.id();
	const id = `help-${uid}`;
	let open = $state(false);
</script>

<button type="button" class="help" class:on={open} popovertarget={id} aria-expanded={open} aria-label="About {title}" title="About {title}"
	><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 5.7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5" /><circle cx="8" cy="11.4" r="0.4" /></svg></button
>
<FloatingPanel {id} {title} width={HELP_WIDTH_PX} bind:open>
	<div class="text">{@render children()}</div>
</FloatingPanel>

<style>
	.help {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border-radius: 50%;
		corner-shape: round;
		font-size: var(--text-small);
		font-weight: 600;
		line-height: 1;
		color: var(--muted);
		background: transparent;
		vertical-align: middle;
	}
	.help svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
	.help:hover,
	.help.on {
		color: var(--text);
		border-color: var(--muted);
	}
	.text {
		font-size: var(--text-body);
		line-height: 1.5;
		color: var(--text-secondary);
	}
	.text :global(p) {
		margin: 0 0 8px;
	}
	.text :global(p:last-child) {
		margin-bottom: 0;
	}
	.text :global(code) {
		font-family: var(--font-mono);
		color: var(--text);
	}
	.text :global(a) {
		color: var(--after);
	}
</style>
