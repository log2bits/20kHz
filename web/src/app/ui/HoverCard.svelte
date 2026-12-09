<script lang="ts">
	// A card of details beside the thing under the pointer or the keyboard focus, past the edge
	// of the panel it's in. It shows after
	// a moment, so sweeping down a list doesn't flash one card after another, and goes as soon as
	// the pointer leaves. It lives at the end of the page, so no panel's overflow clips it.
	import type { Snippet } from 'svelte';

	const GAP_PX = 10;
	/** How close the card may come to the window's edge. */
	const EDGE_PX = 8;

	let {
		anchor,
		open,
		width = 280,
		label,
		interactive = false,
		onpointerenter,
		onpointerleave,
		children,
	}: {
		anchor: HTMLElement | null;
		open: boolean;
		width?: number;
		label: string;
		/** Takes the pointer, for a card with something to hover inside it. */
		interactive?: boolean;
		onpointerenter?: () => void;
		onpointerleave?: () => void;
		children: Snippet;
	} = $props();

	let element = $state<HTMLDivElement | null>(null);
	let position = $state({ left: 0, top: 0 });

	$effect(() => {
		if (!open || !anchor || !element) return;
		const box = anchor.getBoundingClientRect();
		// Past the edge of the panel it's in, so it covers nothing else in its row.
		const panelRight = anchor.closest('aside')?.getBoundingClientRect().right ?? box.right;
		const height = element.offsetHeight;
		position = {
			left: Math.max(EDGE_PX, Math.min(panelRight + GAP_PX, window.innerWidth - width - EDGE_PX)),
			top: Math.max(EDGE_PX, Math.min(box.top + box.height / 2 - height / 2, window.innerHeight - height - EDGE_PX)),
		};
	});

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
</script>

{#if open}
	<div bind:this={element} use:portal class="card" class:interactive role="tooltip" aria-label={label} style:left="{position.left}px" style:top="{position.top}px" style:width="{width}px" {onpointerenter} {onpointerleave}>
		{@render children()}
	</div>
{/if}

<style>
	.card {
		position: fixed;
		z-index: 50;
		padding: 12px 14px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		font-size: var(--size-body);
		pointer-events: none;
	}
	.card.interactive {
		pointer-events: auto;
	}
</style>
