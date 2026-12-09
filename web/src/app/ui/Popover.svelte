<script lang="ts" module>
	/** Counts popovers as they open, so one opened later can tell it's on top. */
	let openings = 0;
</script>

<script lang="ts">
	// A floating panel beside the thing that opened it. The x, a click outside it or Escape
	// closes it, and it can be dragged by any spot that isn't a control. It lives at the end of
	// the page, so no panel's overflow clips it. Its actions are bare icons beside the x, as
	// panels have no footers.
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import { SELECT_LIST_ATTRIBUTE } from './Select.svelte';

	/** Right lines its top up with the anchor's, and right-up its bottom, for an anchor low down. */
	type Side = 'right' | 'right-up' | 'below' | 'above';
	const GAP_PX = 6;
	/** How close a popover may come to the window's edge. */
	const EDGE_PX = 8;
	/** Dragging starts anywhere but on these, so they still work as controls. */
	const CONTROLS = 'button, input, select, textarea, a, label, [contenteditable]';

	let {
		open = $bindable(false),
		anchor,
		side = 'right',
		width = 280,
		label,
		actions,
		children,
	}: { open?: boolean; anchor: Element | null; side?: Side; width?: number; label: string; actions?: Snippet; children: Snippet } = $props();

	let element = $state<HTMLDivElement | null>(null);
	let position = $state({ left: 0, top: 0 });
	let openedAt = $state(0);
	/** Once dragged, it stays where it was put until it's closed. */
	let dragged = $state(false);
	let drag = $state.raw<{ pointerX: number; pointerY: number; left: number; top: number } | null>(null);

	$effect.pre(() => {
		if (open) openedAt = ++openings;
		else dragged = false;
	});

	function place() {
		if (!anchor || !element || dragged) return;
		const box = anchor.getBoundingClientRect();
		const left = side === 'below' || side === 'above' ? box.left : box.right + GAP_PX;
		const tops: Record<Side, number> = {
			right: box.top,
			'right-up': box.bottom - element.offsetHeight,
			below: box.bottom + GAP_PX,
			above: box.top - element.offsetHeight - GAP_PX,
		};
		const top = tops[side];
		position = clamped(left, top);
	}

	$effect(() => {
		if (!open || !element) return;
		place();
		// A panel whose content changes size, like a filtered list, stays lined up with its anchor.
		const observer = new ResizeObserver(place);
		observer.observe(element);
		return () => observer.disconnect();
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
		// A dropdown's list opens in the top layer, outside the popover it belongs to.
		if (target.closest?.(`[${SELECT_LIST_ATTRIBUTE}]`)) return;
		const clickedPopover = target.closest?.('[data-popover]');
		if (clickedPopover && clickedPopover !== element && Number(clickedPopover.getAttribute('data-popover')) > openedAt) return;
		open = false;
	}

	function clamped(left: number, top: number) {
		const height = element?.offsetHeight ?? 0;
		return {
			left: Math.max(EDGE_PX, Math.min(left, window.innerWidth - width - EDGE_PX)),
			top: Math.max(EDGE_PX, Math.min(top, window.innerHeight - height - EDGE_PX)),
		};
	}

	function startDrag(event: PointerEvent) {
		// A dropdown's list is drawn on top but sits inside this popover on the page, so its
		// clicks pass through here too, and taking the pointer would steal them.
		const target = event.target as Element;
		if (event.button !== 0 || target.closest(CONTROLS) || target.closest(`[${SELECT_LIST_ATTRIBUTE}]`)) return;
		drag = { pointerX: event.clientX, pointerY: event.clientY, ...position };
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return;
		dragged = true;
		position = clamped(drag.left + event.clientX - drag.pointerX, drag.top + event.clientY - drag.pointerY);
	}

	function endDrag() {
		drag = null;
	}

	function keyDown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}
</script>

<svelte:window onpointerdown={pointerDown} onkeydown={keyDown} onresize={place} />

{#if open}
	<div
		class="popover"
		class:dragging={dragged && drag}
		data-popover={openedAt}
		role="dialog"
		tabindex="-1"
		aria-label={label}
		bind:this={element}
		use:portal
		style:left="{position.left}px"
		style:top="{position.top}px"
		style:width="{width}px"
		onpointerdown={startDrag}
		onpointermove={moveDrag}
		onpointerup={endDrag}
		onpointercancel={endDrag}
	>
		<div class="corner">
			{#if actions}{@render actions()}<span class="divider"></span>{/if}
			<button class="bare-icon" aria-label="Close" onclick={() => (open = false)}><Icon name="close" size={13} /></button>
		</div>
		{@render children()}
	</div>
{/if}

<style>
	.popover {
		position: fixed;
		z-index: 50;
		padding: 12px 14px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		max-height: calc(100vh - 16px);
		overflow-y: auto;
		font-size: var(--size-body);
		cursor: grab;
		touch-action: none;
	}
	.dragging {
		cursor: grabbing;
		user-select: none;
	}
	/* Floats into the corner, so the title's line wraps around it rather than under it. */
	/* Every popover's title, in the panel headers' size. */
	.popover :global(.title) {
		margin-bottom: 12px;
		font-size: var(--size-heading);
		font-weight: 600;
		line-height: 22px;
	}
	.corner {
		float: right;
		display: flex;
		align-items: center;
		gap: 2px;
		margin: -6px -8px 0 8px;
	}
	.corner :global(.bare-icon) {
		width: 22px;
		height: 22px;
	}
	.divider {
		width: 1px;
		height: 14px;
		margin: 0 4px;
		background: var(--line-strong);
	}
</style>
