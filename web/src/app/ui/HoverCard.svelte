<script lang="ts">
	// A card of details beside the thing under the pointer or the keyboard focus, past the edge
	// of the panel it's in. It lives at the end of the page, so no panel's overflow clips it.
	import { MARGIN } from './geometry';
	import type { Snippet } from 'svelte';

	/** Out from the panel's edge, as far as the graph's legend sits from it. */
	const GAP_PX = MARGIN;
	/** How close the card may come to the window's edge. */
	const EDGE_PX = MARGIN;

	let {
		anchor,
		open,
		width = 280,
		label,
		interactive = false,
		onpointerenter,
		onpointerleave,
		onuse,
		element = $bindable(null),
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
		/** Told when something inside it is clicked or focused, for a card that stays once used. */
		onuse?: () => void;
		element?: HTMLDivElement | null;
		children: Snippet;
	} = $props();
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
	<div bind:this={element} use:portal class="card panel floating" class:interactive role={interactive ? 'dialog' : 'tooltip'} aria-label={label} style:left="{position.left}px" style:top="{position.top}px" style:width="{width}px" {onpointerenter} {onpointerleave} onpointerdowncapture={onuse} onfocusin={onuse}>
		{@render children()}
	</div>
{/if}

<style>
	.card {
		position: fixed;
		z-index: 50;
		pointer-events: none;
	}
	.card.interactive {
		pointer-events: auto;
	}
</style>
