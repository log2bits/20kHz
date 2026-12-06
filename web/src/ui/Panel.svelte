<script lang="ts" module>
	export interface PanelTab {
		value: string;
		label: string;
		count?: string | number;
	}
</script>

<script lang="ts">
	// Every box in the app. A docked panel sits in the layout. A floating one opens beside the
	// button that opened it, drags by its header, remembers where it was dragged, and closes with
	// its x or Escape. A transient one, like help, also closes on a click outside it.
	import type { Snippet } from 'svelte';
	import HelpButton from './HelpButton.svelte';
	import IconButton from './IconButton.svelte';
	import { floating as panels, portal, type Position } from './floating.svelte';
	import type { HelpId } from './help';

	let {
		title,
		name = false,
		help,
		count,
		floating = false,
		open = $bindable(false),
		anchor = null,
		placeKey,
		width = 340,
		transient = false,
		flush = false,
		tabs,
		tab = $bindable(''),
		actions,
		children,
	}: {
		title: string;
		/** The title is a name that can change, like a curve's, so it keeps its case. */
		name?: boolean;
		help?: HelpId;
		count?: string | number;
		floating?: boolean;
		open?: boolean;
		/** What a floating panel opens beside, when there's no remembered place. */
		anchor?: HTMLElement | null;
		/** Floating panels with the same key open where the last one was dragged. */
		placeKey?: string;
		width?: number;
		transient?: boolean;
		/** The body has no padding or gaps, for content like the graph. */
		flush?: boolean;
		/** Views that share the panel, switched in its header. The title then names the switch. */
		tabs?: PanelTab[];
		tab?: string;
		actions?: Snippet;
		children: Snippet;
	} = $props();

	/** Floating panels stay at least this far inside the window. */
	const EDGE = 8;
	/** Space between a panel and the button that opened it. */
	const ANCHOR_GAP = 6;
	const id = $props.id();

	let position = $state<Position>({ left: EDGE, top: EDGE });
	let layer = $state(0);
	let element = $state<HTMLElement | null>(null);

	function close() {
		open = false;
	}

	function clamp(next: Position): Position {
		if (!element) return next;
		const maxLeft = Math.max(EDGE, window.innerWidth - element.offsetWidth - EDGE);
		const maxTop = Math.max(EDGE, window.innerHeight - element.offsetHeight - EDGE);
		return { left: Math.round(Math.min(maxLeft, Math.max(EDGE, next.left))), top: Math.round(Math.min(maxTop, Math.max(EDGE, next.top))) };
	}

	/** Under the anchor, or over it when there's more room there, right edges lined up. */
	function besideAnchor(panel: HTMLElement, target: DOMRect): Position {
		const roomBelow = window.innerHeight - target.bottom - ANCHOR_GAP - EDGE;
		const above = panel.offsetHeight > roomBelow && target.top > roomBelow;
		return { left: target.right - panel.offsetWidth, top: above ? target.top - ANCHOR_GAP - panel.offsetHeight : target.bottom + ANCHOR_GAP };
	}

	/** Beside the floating panel it was opened from, right of it when there's room, so the two
	 *  read side by side and neither covers the other. */
	function besidePanel(panel: HTMLElement, host: DOMRect): Position {
		const right = host.right + ANCHOR_GAP;
		const fitsRight = right + panel.offsetWidth <= window.innerWidth - EDGE;
		return { left: fitsRight ? right : host.left - ANCHOR_GAP - panel.offsetWidth, top: host.top };
	}

	function besideOpener(panel: HTMLElement, opener: HTMLElement): Position {
		const host = opener.closest('.floating');
		return host ? besidePanel(panel, host.getBoundingClientRect()) : besideAnchor(panel, opener.getBoundingClientRect());
	}

	function centered(panel: HTMLElement): Position {
		return { left: (window.innerWidth - panel.offsetWidth) / 2, top: (window.innerHeight - panel.offsetHeight) / 3 };
	}

	function raise() {
		layer = panels.raise(id, close);
	}

	/** Places a floating panel as it opens and keeps it in the window. */
	function placeWhenOpened(panel: HTMLElement) {
		const remembered = placeKey ? panels.position(placeKey) : undefined;
		position = clamp(remembered ?? (anchor ? besideOpener(panel, anchor) : centered(panel)));
		raise();
		const keepInside = () => (position = clamp(position));
		const closeOutside = (event: PointerEvent) => {
			const target = event.target as Node;
			if (!panel.contains(target) && !anchor?.contains(target)) close();
		};
		window.addEventListener('resize', keepInside);
		if (transient) document.addEventListener('pointerdown', closeOutside, true);
		return () => {
			panels.closed(id);
			window.removeEventListener('resize', keepInside);
			document.removeEventListener('pointerdown', closeOutside, true);
		};
	}

	let drag: { pointerX: number; pointerY: number; from: Position } | null = null;

	function startDrag(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (!floating || event.button !== 0 || (event.target as HTMLElement).closest('button, input, select, a')) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		drag = { pointerX: event.clientX, pointerY: event.clientY, from: position };
	}

	function moveDrag(event: PointerEvent) {
		if (!drag) return;
		position = clamp({ left: drag.from.left + event.clientX - drag.pointerX, top: drag.from.top + event.clientY - drag.pointerY });
	}

	function endDrag() {
		if (drag && placeKey) panels.remember(placeKey, position);
		drag = null;
	}
</script>

{#snippet panel()}
	<!-- Dragging a panel is a mouse and touch convenience. Nothing needs it to work. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<header class="head" class:draggable={floating} onpointerdown={startDrag} onpointermove={moveDrag} onpointerup={endDrag} onpointercancel={endDrag}>
		{#if tabs}
			<div class="tabs" role="tablist" aria-label={title}>
				{#each tabs as choice (choice.value)}
					<span class="tab-group">
						<button
							id={choice.value === tab ? `${id}-title` : undefined}
							class="title caps tab"
							role="tab"
							aria-selected={choice.value === tab}
							onclick={() => (tab = choice.value)}
							onpointerdown={(event) => event.stopPropagation()}
						>
							{choice.label}{#if choice.count !== undefined}<span class="count">{choice.count}</span>{/if}
						</button>
						<!-- Help belongs to the picked tab, so it sits right after it. -->
						{#if help && choice.value === tab}<HelpButton topic={help} />{/if}
					</span>
				{/each}
			</div>
		{:else}
			<h2 id="{id}-title" class="title" class:name class:caps={!name}>{title}</h2>
			{#if help}<HelpButton topic={help} />{/if}
		{/if}
		{#if count !== undefined}<span class="count">{count}</span>{/if}
		<div class="icons">
			{@render actions?.()}
			{#if floating}
				{#if actions}<span class="icon-divider" aria-hidden="true"></span>{/if}
				<IconButton icon="cross" label="Close" onclick={close} />
			{/if}
		</div>
	</header>
	<div class="body" class:flush>
		{@render children()}
	</div>
{/snippet}

{#if floating}
	{#if open}
		<div
			bind:this={element}
			class="panel floating"
			role="dialog"
			tabindex="-1"
			aria-labelledby="{id}-title"
			style:left="{position.left}px"
			style:top="{position.top}px"
			style:width="min({width}px, calc(100vw - {EDGE * 2}px))"
			style:z-index={layer}
			onpointerdown={raise}
			{@attach portal}
			{@attach placeWhenOpened}
		>
			{@render panel()}
		</div>
	{/if}
{:else}
	<section class="panel docked" aria-labelledby="{id}-title">
		{@render panel()}
	</section>
{/if}

<style>
	/* Docked and floating panels share one surface, a header and a body. A panel's actions are
	   icons in its header, so there's no footer. */
	.panel {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		background: var(--background-b);
		border: 1px solid var(--line);
		border-radius: var(--r-card);
		box-shadow: var(--shadow-docked);
		font-size: var(--text-detail);
		overflow: hidden;
	}
	.floating {
		position: fixed;
		max-height: calc(100dvh - 16px);
		box-shadow: var(--shadow-floating);
		/* It can sit inside any text, so it starts from plain text, not that text's. */
		font-weight: 400;
		text-transform: none;
		letter-spacing: normal;
		text-align: left;
		white-space: normal;
	}
	/* The header takes background A, and the controls in it B, one step darker. */
	.head {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		min-height: calc(var(--row) + var(--pad) * 2 + 1px);
		padding: var(--pad);
		background: var(--background-a);
		--field: var(--background-b);
		padding-left: calc(var(--pad) * 2);
		border-bottom: 1px solid var(--line);
	}
	.draggable {
		cursor: grab;
		touch-action: none;
	}
	.draggable:active {
		cursor: grabbing;
	}
	/* A panel's own title is the first thing to read, so it's bigger and brighter. Trimmed to
	   its capitals, so it centers with the help button beside it. */
	.title {
		min-width: 0;
		font-size: var(--title-size);
		font-weight: 600;
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title.caps {
		text-box: trim-both cap alphabetic;
		letter-spacing: 0.06em;
	}
	/* A docked panel's title, or its picked tab, is underlined in the accent where the header
	   meets the body. It reaches the header's bottom edge and sits over its border. */
	.docked .title:not(.tab) {
		align-self: stretch;
		display: flex;
		align-items: center;
		margin: calc(var(--pad) * -1) 0 calc(var(--pad) * -1 - 1px);
		border-bottom: 2px solid var(--accent);
	}
	.tabs {
		display: flex;
		align-self: stretch;
		gap: calc(var(--pad) * 3);
	}
	/* A tab and, when it's picked, its help button. */
	.tab-group {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
	}
	/* A tab is its title with no box. The other tabs are dimmer until picked. */
	.tab {
		gap: 6px;
		display: flex;
		align-items: center;
		align-self: stretch;
		height: auto;
		margin: calc(var(--pad) * -1) 0 calc(var(--pad) * -1 - 1px);
		padding: 0;
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		background: transparent;
		color: var(--faint);
		text-box: normal;
	}
	.tab:hover:not(:disabled) {
		background: transparent;
		color: var(--text);
	}
	.tab[aria-selected='true'] {
		color: var(--text);
		border-bottom-color: var(--accent);
	}
	.tab .count {
		text-box: normal;
	}
	/* A name can be any length, so it gives way to the icons. */
	.title.name {
		line-height: var(--row);
	}
	/* Digits are as tall as capitals, so the count centers like the title beside it. */
	.count {
		text-box: trim-both cap alphabetic;
		color: var(--faint);
		font-size: var(--text-small);
	}
	.icons {
		flex: none;
		display: flex;
		align-items: center;
		gap: 2px;
		margin-left: auto;
	}
	/* Above and below, the body keeps the same space as between the things stacked in it. */
	.body {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: var(--space-stack) var(--pad);
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.body.flush {
		padding: 0;
		gap: 0;
		overflow: hidden;
	}
</style>
