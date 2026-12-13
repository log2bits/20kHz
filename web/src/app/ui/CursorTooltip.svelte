<script lang="ts">
	// The app's one tooltip, in place of the browser's. Anything with a `title` gets it: the
	// title moves to `data-tooltip` so the browser's slow, unstyled one never shows, and this
	// shows the text right away beside the cursor. It's a popover so it sits above dropdown lists.
	import { onMount } from 'svelte';

	const TOOLTIP_ATTRIBUTE = 'data-tooltip';
	/** From the cursor's tip, so the box doesn't cover what's pointed at. */
	const OFFSET_X_PX = 12;
	const OFFSET_Y_PX = 18;
	const EDGE_PX = 8;

	let element = $state<HTMLDivElement | null>(null);
	let text = $state('');
	let target: Element | null = null;
	let pointer = { x: 0, y: 0 };

	/** Moves an element's title to the tooltip attribute. An icon button's title is often its
	 *  only name, so it also becomes the label there. */
	function adopt(node: Element) {
		const title = node.getAttribute('title');
		if (title === null) return;
		node.removeAttribute('title');
		node.setAttribute(TOOLTIP_ATTRIBUTE, title);
		const named = node.hasAttribute('aria-label') || node.hasAttribute('aria-labelledby');
		if (!named && !node.textContent?.trim()) node.setAttribute('aria-label', title);
		if (node === target) show(node);
	}

	function show(node: Element) {
		const tip = node.getAttribute(TOOLTIP_ATTRIBUTE);
		if (!element || !tip) return hide();
		target = node;
		text = tip;
		// Shown again each time, so it's the newest thing in the top layer.
		if (element.matches(':popover-open')) element.hidePopover();
		element.showPopover();
		place();
	}

	function hide() {
		target = null;
		if (element?.matches(':popover-open')) element.hidePopover();
	}

	function place() {
		if (!element || !target) return;
		const { offsetWidth: width, offsetHeight: height } = element;
		const fitsRight = pointer.x + OFFSET_X_PX + width <= window.innerWidth - EDGE_PX;
		const fitsBelow = pointer.y + OFFSET_Y_PX + height <= window.innerHeight - EDGE_PX;
		const left = fitsRight ? pointer.x + OFFSET_X_PX : pointer.x - OFFSET_X_PX - width;
		const top = fitsBelow ? pointer.y + OFFSET_Y_PX : pointer.y - OFFSET_X_PX - height;
		element.style.left = `${Math.max(EDGE_PX, left)}px`;
		element.style.top = `${Math.max(EDGE_PX, top)}px`;
	}

	function pointerOver(event: PointerEvent) {
		if (event.pointerType === 'touch' || event.buttons !== 0) return;
		pointer = { x: event.clientX, y: event.clientY };
		const node = (event.target as Element).closest?.(`[${TOOLTIP_ATTRIBUTE}]`) ?? null;
		if (node === target) return;
		if (node) show(node);
		else hide();
	}

	function pointerMove(event: PointerEvent) {
		pointer = { x: event.clientX, y: event.clientY };
		if (event.buttons !== 0) hide();
		else place();
	}

	onMount(() => {
		document.querySelectorAll('[title]').forEach(adopt);
		// Titles change and new ones mount all the time, like Play becoming Pause.
		const observer = new MutationObserver((changes) => {
			for (const change of changes) {
				if (change.type === 'attributes') adopt(change.target as Element);
				else for (const added of change.addedNodes) if (added instanceof Element) [added, ...added.querySelectorAll('[title]')].forEach(adopt);
			}
			if (target && !target.isConnected) hide();
		});
		observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
		return () => observer.disconnect();
	});
</script>

<svelte:window
	onpointerovercapture={pointerOver}
	onpointermovecapture={pointerMove}
	onpointerdowncapture={hide}
	onkeydowncapture={hide}
	onwheelcapture={hide}
	onpointeroutcapture={(event) => {
		if (event.relatedTarget === null) hide();
	}}
	onblur={hide}
/>

<div bind:this={element} class="tooltip" popover="manual" role="tooltip">{text}</div>

<style>
	/* Small enough to sit by the cursor: a level 1 box with a gap around a line of text. */
	.tooltip {
		position: fixed;
		inset: auto;
		margin: 0;
		max-width: 280px;
		padding: var(--gap) var(--icon-gap);
		border: 0;
		border-radius: var(--radius-control);
		background: var(--surface-1);
		box-shadow: var(--edge), var(--shadow-floating);
		color: var(--text-main);
		font-size: var(--size-small);
		line-height: var(--line);
		pointer-events: none;
		overflow-wrap: break-word;
	}
</style>
