<script lang="ts" module>
	/** Counts popovers as they open, so one opened later can tell it's on top. */
	let openings = 0;
</script>

<script lang="ts">
	// A floating panel beside the thing that opened it. The x, a click outside it or Escape
	// closes it, and it can be dragged by any spot that isn't a control. It lives at the end of
	// the page, so no panel's overflow clips it. It's a floating panel: its title row holds its
	// actions and the x, and what's in it is laid out by the kit (docs/ui-system.md).
	import { markClosingPress } from './pressDismiss';
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import { MARGIN } from './geometry';
	import { SELECT_LIST_ATTRIBUTE } from './Select.svelte';

	/** Right lines its top up with the anchor's, and right-up its bottom, for an anchor low down. */
	type Side = 'right' | 'right-up' | 'below' | 'above';
	/** How far it sits from its anchor, and the closest it comes to the window's edge. */
	const GAP_PX = MARGIN;
	const EDGE_PX = MARGIN;
	/** Dragging starts anywhere but on these, so they still work as controls. */
	const CONTROLS = 'button, input, select, textarea, a, label, [contenteditable]';

	let {
		open = $bindable(false),
		anchor,
		side = 'right',
		width = 280,
		label,
		title,
		heading,
		actions,
		closable = true,
		stays = false,
		children,
	}: {
		open?: boolean;
		anchor: Element | null;
		side?: Side;
		width?: number;
		label: string;
		/** The title along its top. Its actions and the x sit at the end of the same row. */
		title?: string;
		/** A richer title, like a swatch then a name, in place of the title. */
		heading?: Snippet;
		actions?: Snippet;
		/** A menu closes on a pick, Escape or a click outside, so it has no close button. */
		closable?: boolean;
		/** A tool used alongside the rest of the app, like Blind ranking with the Player, stays open
		 * through clicks elsewhere and closes only by its x or Escape. */
		stays?: boolean;
		children: Snippet;
	} = $props();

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
		// Beside a side panel, it opens past the panel's edge, a margin out like a hover card.
		const right = Math.max(box.right, anchor.closest('aside')?.getBoundingClientRect().right ?? box.right);
		const left = side === 'below' || side === 'above' ? box.left : right + GAP_PX;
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
		if (!open || stays || element?.contains(target) || anchor?.contains(target)) return;
		// A popover opened from inside this one sits outside it on the page, but using it
		// shouldn't close this one.
		// A dropdown's list opens in the top layer, outside the popover it belongs to.
		if (target.closest?.(`[${SELECT_LIST_ATTRIBUTE}]`)) return;
		const clickedPopover = target.closest?.('[data-popover]');
		if (clickedPopover && clickedPopover !== element && Number(clickedPopover.getAttribute('data-popover')) > openedAt) return;
		markClosingPress(event);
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

	/** Escape closes it, unless something in it used the key already, like a search box clearing. */
	function keyDown(event: KeyboardEvent) {
		if (open && event.key === 'Escape' && !event.defaultPrevented) open = false;
	}
</script>

<svelte:window onpointerdown={pointerDown} onkeydown={keyDown} onresize={place} />

{#if open}
	<div
		class="popover panel floating"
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
		{#if title || heading || actions || closable}
			<div class="title-row">
				{#if heading}<span class="heading inline">{@render heading()}</span>{:else if title}<span class="label">{title}</span>{/if}
				<span class="end inline">
					{#if actions}{@render actions()}{/if}
					{#if closable}<button class="control quiet square" aria-label="Close" onclick={() => (open = false)}><Icon name="close" size={14} /></button>{/if}
				</span>
			</div>
		{/if}
		{@render children()}
	</div>
{/if}

<style>
	.popover {
		position: fixed;
		z-index: 50;
		max-height: calc(100vh - 2 * var(--margin));
		overflow-y: auto;
		cursor: grab;
		touch-action: none;
	}
	.dragging {
		cursor: grabbing;
		user-select: none;
	}
	.heading {
		min-width: 0;
		gap: var(--icon-gap);
	}
	.heading > :global(*) {
		flex: none;
	}
	.heading > :global(.label) {
		flex: 1;
	}
	.label,
	.heading > :global(.label) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
