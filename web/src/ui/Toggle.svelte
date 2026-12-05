<script lang="ts">
	// A button that stays on. On, it takes the picked outline and fill.
	import type { Snippet } from 'svelte';

	let { pressed, title, disabled = false, onchange, children }: { pressed: boolean; title?: string; disabled?: boolean; onchange: (pressed: boolean) => void; children: Snippet } = $props();
</script>

<button class="toggle" aria-pressed={pressed} {title} {disabled} onclick={() => onchange(!pressed)}>{@render children()}</button>

<style>
	.toggle {
		align-self: flex-start;
		color: var(--muted);
	}
	.toggle[aria-pressed='true'] {
		border-color: var(--selected-border);
		background: var(--selected);
		color: var(--accent);
	}
</style>
