<script lang="ts" module>
	/** Counts popovers as they open, so one opened later can tell it's on top. */
	let openings = 0;
</script>

<script lang="ts">
	// A floating panel beside the thing that opened it. A click outside it or Escape closes it.
	// It lives at the end of the page, so no panel's overflow clips it.
	import type { Snippet } from 'svelte';

	type Side = 'right' | 'below';
	const GAP_PX = 6;
	/** How close a popover may come to the window's edge. */
	const EDGE_PX = 8;

	let {
		open = $bindable(false),
		anchor,
		side = 'right',
		width = 280,
		label,
		children,
	}: { open?: boolean; anchor: HTMLElement | null; side?: Side; width?: number; label: string; children: Snippet } = $props();

	let element = $state<HTMLDivElement | null>(null);
	let position = $state({ left: 0, top: 0 });
	let openedAt = $state(0);

	$effect.pre(() => {
		if (open) openedAt = ++openings;
	});

	function place() {
		if (!anchor || !element) return;
		const box = anchor.getBoundingClientRect();
		const height = element.offsetHeight;
		const left = side === 'right' ? box.right + GAP_PX : box.left;
		const top = side === 'right' ? box.top : box.bottom + GAP_PX;
		position = {
			left: Math.max(EDGE_PX, Math.min(left, window.innerWidth - width - EDGE_PX)),
			top: Math.max(EDGE_PX, Math.min(top, window.innerHeight - height - EDGE_PX)),
		};
	}

	$effect(() => {
		if (open && element) place();
	});

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	function pointerDown(event: PointerEvent) {
		const target = event.target as Element;
		if (!open || element?.contains(target) || anchor?.contains(target)) return;
		// A popover opened from inside this one sits outside it on the page, but using it
		// shouldn't close this one.
		const clickedPopover = target.closest?.('[data-popover]');
		if (clickedPopover && clickedPopover !== element && Number(clickedPopover.getAttribute('data-popover')) > openedAt) return;
		open = false;
	}

	function keyDown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}
</script>

<svelte:window onpointerdown={pointerDown} onkeydown={keyDown} onresize={place} />

{#if open}
	<div class="popover" data-popover={openedAt} role="dialog" aria-label={label} bind:this={element} use:portal style:left="{position.left}px" style:top="{position.top}px" style:width="{width}px">
		{@render children()}
	</div>
{/if}

<style>
	.popover {
		position: fixed;
		z-index: 50;
		padding: 12px 14px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		font-size: 13.5px;
	}
</style>
