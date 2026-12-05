<script lang="ts">
	// A panel that floats next to the button that opens it, so nothing on the page moves. The
	// button opens it with `popovertarget={id}`. Escape, a click outside or the close button
	// shut it, and only one is open at a time.
	import type { Snippet } from 'svelte';
	import CrossIcon from './CrossIcon.svelte';

	let {
		id,
		title,
		open = $bindable(false),
		width = 380,
		children,
	}: { id: string; title: string; open?: boolean; width?: number; children: Snippet } = $props();

	/** Space between the button and the panel. */
	const GAP_PX = 6;
	/** The panel stays at least this far from the window's edges. */
	const EDGE_PX = 8;
	const MIN_HEIGHT_PX = 160;

	let panel = $state<HTMLDivElement | null>(null);
	let body = $state<HTMLDivElement | null>(null);
	let top = $state(0);
	let left = $state(0);
	let maxHeight = $state<number | null>(null);

	function anchor(): Element | null {
		return document.querySelector(`[popovertarget="${CSS.escape(id)}"]`);
	}

	/** Under the button, or over it when there's more room there, kept inside the window. */
	function place() {
		const button = anchor();
		if (!panel || !body || !button) return;
		const target = button.getBoundingClientRect();
		const panelWidth = panel.offsetWidth;
		// The body scrolls inside the panel, so the panel's own height is already squeezed.
		const wanted = panel.offsetHeight - body.clientHeight + body.scrollHeight;
		const roomBelow = window.innerHeight - target.bottom - GAP_PX - EDGE_PX;
		const roomAbove = target.top - GAP_PX - EDGE_PX;
		const above = wanted > roomBelow && roomAbove > roomBelow;
		maxHeight = Math.max(MIN_HEIGHT_PX, above ? roomAbove : roomBelow);
		const height = Math.min(wanted, maxHeight);
		top = above ? target.top - GAP_PX - height : target.bottom + GAP_PX;
		const rightAligned = target.right - panelWidth;
		left = Math.min(Math.max(EDGE_PX, rightAligned), window.innerWidth - panelWidth - EDGE_PX);
	}

	function toggled(event: ToggleEvent) {
		open = event.newState === 'open';
		if (open) place();
	}

	// Opening from code, like a new curve's settings, as well as from the button.
	$effect(() => {
		if (!panel) return;
		const shown = panel.matches(':popover-open');
		if (open && !shown) panel.showPopover();
		if (!open && shown) panel.hidePopover();
	});

	$effect(() => {
		if (!open || !panel) return;
		const follow = () => place();
		const resized = new ResizeObserver(follow);
		resized.observe(panel);
		if (body?.firstElementChild) resized.observe(body.firstElementChild);
		window.addEventListener('resize', follow);
		window.addEventListener('scroll', follow, true);
		return () => {
			resized.disconnect();
			window.removeEventListener('resize', follow);
			window.removeEventListener('scroll', follow, true);
		};
	});
</script>

<div
	bind:this={panel}
	{id}
	popover="auto"
	class="floating"
	role="dialog"
	aria-label={title}
	ontoggle={toggled}
	style:top="{top}px"
	style:left="{left}px"
	style:width="min({width}px, calc(100vw - {EDGE_PX * 2}px))"
	style:max-height={maxHeight === null ? undefined : `${maxHeight}px`}
>
	<header>
		<h3>{title}</h3>
		<button class="close" aria-label="Close" onclick={() => (open = false)}><CrossIcon /></button>
	</header>
	<div class="body" bind:this={body}>
		{#if open}<div>{@render children()}</div>{/if}
	</div>
</div>

<style>
	.floating {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 0;
		box-sizing: border-box;
		display: none;
		flex-direction: column;
		overflow: hidden;
		background: var(--panel);
		color: var(--text);
		/* It can sit inside a heading or legend, so it starts from plain text, not theirs. */
		font-size: var(--text-body);
		font-weight: 400;
		line-height: normal;
		letter-spacing: normal;
		text-transform: none;
		text-align: left;
		white-space: normal;
		border: 1px solid var(--border);
		border-radius: var(--radius-card);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.45);
	}
	.floating:popover-open {
		display: flex;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 6px 6px 12px;
		border-bottom: 1px solid var(--grid);
	}
	h3 {
		font-size: var(--text-body);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.close {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border-color: transparent;
		background: transparent;
		color: var(--muted);
	}
	.body {
		overflow-y: auto;
		padding: 10px 12px 12px;
		scrollbar-width: thin;
	}
</style>
