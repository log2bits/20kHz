<script lang="ts">
	// The nodes and the wires between them on a dotted plane. Drag the plane to pan, scroll to
	// zoom, and drag a node to move it. The picked node's chain stands out.
	import type { Player } from '../../lib/audio/player.svelte';
	import NodeCard from './NodeCard.svelte';
	import { extentOf, inputY, NODE_WIDTH, outputY, placeNodes, wirePath, type Point } from './nodeLayout';
	import type { ProjectGraph, ProjectNode } from './projectGraph';
	import type { NodeView } from './nodeView.svelte';

	const MIN_ZOOM = 0.4;
	const MAX_ZOOM = 1.6;
	/** Each notch of the wheel zooms by this much. */
	const WHEEL_ZOOM_STEP = 1.1;
	/** A press that moves less than this, in pixels, is a click. */
	const DRAG_THRESHOLD_PX = 3;

	let { graph, view, player, onopen }: { graph: ProjectGraph; view: NodeView; player: Player; onopen: (node: ProjectNode) => void } = $props();

	const placed = $derived(placeNodes(graph, view.moved));
	const byId = $derived(new Map(placed.map((each) => [each.node.id, each])));
	const extent = $derived(extentOf(placed));
	const picked = $derived(view.pickedId ? byId.get(view.pickedId)?.node : undefined);

	/** In the picked node's chain, or wired straight to the picked node. */
	function isLit(node: ProjectNode): boolean {
		if (!picked) return false;
		return node.id === picked.id || (picked.itemId !== null && node.itemId === picked.itemId);
	}

	const wires = $derived(
		graph.wires.flatMap((wire) => {
			const from = byId.get(wire.from);
			const to = byId.get(wire.to);
			if (!from || !to) return [];
			const start = { x: from.x + NODE_WIDTH, y: from.y + outputY(from.node) };
			const end = { x: to.x, y: to.y + inputY(to.node, wire.port) };
			const lit = isLit(from.node) || isLit(to.node);
			return [{ key: `${wire.from}>${wire.to}:${wire.port}`, path: wirePath(start, end), lit, desktopOnly: wire.desktopOnly }];
		}),
	);

	let viewportWidth = $state(0);
	let viewportHeight = $state(0);
	$effect(() => {
		if (view.fitWanted && viewportWidth > 0) view.fit(extent, { width: viewportWidth, height: viewportHeight });
	});

	type Held = { kind: 'pan'; pointer: Point; startPan: Point } | { kind: 'node'; id: string; pointer: Point; startSpot: Point; movedYet: boolean };
	let held: Held | null = null;

	function pressNode(event: PointerEvent, id: string) {
		if (event.button !== 0) return;
		event.stopPropagation();
		view.pickedId = id;
		const spot = byId.get(id)!;
		held = { kind: 'node', id, pointer: { x: event.clientX, y: event.clientY }, startSpot: { x: spot.x, y: spot.y }, movedYet: false };
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function pressPlane(event: PointerEvent) {
		if (event.button !== 0) return;
		view.pickedId = null;
		held = { kind: 'pan', pointer: { x: event.clientX, y: event.clientY }, startPan: { ...view.pan } };
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent) {
		if (!held) return;
		const dx = event.clientX - held.pointer.x;
		const dy = event.clientY - held.pointer.y;
		if (held.kind === 'pan') {
			view.pan = { x: held.startPan.x + dx, y: held.startPan.y + dy };
			return;
		}
		if (!held.movedYet && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
		held.movedYet = true;
		view.moved = new Map(view.moved).set(held.id, { x: held.startSpot.x + dx / view.zoom, y: held.startSpot.y + dy / view.zoom });
	}

	function wheel(event: WheelEvent) {
		event.preventDefault();
		const viewport = event.currentTarget as HTMLElement;
		const bounds = viewport.getBoundingClientRect();
		const pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
		const { zoom, pan } = view;
		const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * (event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP)));
		// The spot under the pointer stays under it.
		view.pan = { x: pointer.x - ((pointer.x - pan.x) * next) / zoom, y: pointer.y - ((pointer.y - pan.y) * next) / zoom };
		view.zoom = next;
	}
</script>

<!-- Focusing a node would scroll the clipped plane, so the scroll is put back. Panning moves it instead. -->
<div
	class="viewport"
	role="presentation"
	bind:clientWidth={viewportWidth}
	bind:clientHeight={viewportHeight}
	onscroll={(event) => event.currentTarget.scrollTo(0, 0)}
	onpointerdown={pressPlane} onpointermove={move} onpointerup={() => (held = null)} onpointercancel={() => (held = null)} onwheel={wheel}>
	<div class="plane" style:width="{extent.width}px" style:height="{extent.height}px" style:transform="translate({view.pan.x}px, {view.pan.y}px) scale({view.zoom})">
		<svg class="wires" width={extent.width} height={extent.height} aria-hidden="true">
			{#each wires as wire (wire.key)}
				<path d={wire.path} class:lit={wire.lit} class:desktop-only={wire.desktopOnly} />
			{/each}
		</svg>
		{#each placed as each (each.node.id)}
			<NodeCard placed={each} picked={each.node.id === view.pickedId} lit={isLit(each.node)} {player} onpress={(event) => pressNode(event, each.node.id)} onopen={() => onopen(each.node)} />
		{/each}
	</div>
</div>

<style>
	.viewport {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		background-color: var(--surface-0);
		background-image: radial-gradient(circle, var(--line-strong) 1px, transparent 1.2px);
		background-size: 18px 18px;
		cursor: default;
		touch-action: none;
	}
	.plane {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
	}
	.wires {
		position: absolute;
		inset: 0;
		overflow: visible;
		pointer-events: none;
	}
	path {
		fill: none;
		stroke: var(--text-off);
		stroke-width: 1.5;
	}
	path.lit {
		stroke: var(--accent);
		stroke-width: 2;
	}
	path.desktop-only {
		stroke-dasharray: 3 4;
	}
</style>
