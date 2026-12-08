<script lang="ts">
	// The EQ workspace: the graph with a handle per filter and the filter table under it, and
	// the EQ's settings and result on the left, where the DB keeps the library. It EQs the curves of the mode picked in the DB.
	import EqGraph from './EqGraph.svelte';
	import EqPanel from './EqPanel.svelte';
	import FilterTable from './FilterTable.svelte';
	import type { ShownLines } from './eqLines';
	import type { Library } from '../../lib/library.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, setup, library, sources, workspaces, shown = $bindable(), onopendb }: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; shown: ShownLines; onopendb: () => void } = $props();

	/** The table's header, its column names and three rows, as FilterTable sizes them. */
	const MIN_TABLE_PX = 36 + 26 + 3 * 32;
	/** Room for the plot to stay readable. */
	const MIN_GRAPH_PX = 220;
	/** How much of the height the table starts with, before it's dragged. */
	const FIRST_TABLE_SHARE = 0.32;
	const KEY_STEP_PX = 24;

	let centerHeight = $state(0);
	/** Null until the divider is dragged. */
	let chosenHeight = $state<number | null>(null);
	const tableHeight = $derived(Math.max(MIN_TABLE_PX, Math.min(centerHeight - MIN_GRAPH_PX, chosenHeight ?? centerHeight * FIRST_TABLE_SHARE)));
	let drag: { startY: number; startHeight: number } | null = null;

	function startDrag(event: PointerEvent) {
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { startY: event.clientY, startHeight: tableHeight };
	}
	function moveDrag(event: PointerEvent) {
		if (drag) chosenHeight = drag.startHeight - (event.clientY - drag.startY);
	}
	function keyResize(event: KeyboardEvent) {
		const step = { ArrowUp: KEY_STEP_PX, ArrowDown: -KEY_STEP_PX }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		chosenHeight = tableHeight + step;
	}
</script>

<div class="eq-workspace">
	<EqPanel {studio} {setup} {library} {sources} {workspaces} {onopendb} />
	<main class="center" bind:clientHeight={centerHeight}>
		<EqGraph {library} {studio} bind:shown />
		<!-- A focusable separator is how ARIA spells a splitter, which Svelte's check doesn't know. -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div
			class="divider"
			role="separator"
			aria-orientation="horizontal"
			aria-label="Resize the filter table"
			aria-valuenow={Math.round(tableHeight)}
			aria-valuemin={MIN_TABLE_PX}
			aria-valuemax={Math.round(centerHeight - MIN_GRAPH_PX)}
			tabindex="0"
			title="Drag to resize the filter table"
			onpointerdown={startDrag}
			onpointermove={moveDrag}
			onpointerup={() => (drag = null)}
			onpointercancel={() => (drag = null)}
			onkeydown={keyResize}
		></div>
		<div class="table-room" style:min-height="{tableHeight}px">
			<FilterTable {studio} {setup} />
		</div>
	</main>
</div>

<style>
	.eq-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.center {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 0 12px 0 0;
		overflow: hidden;
	}
	/* At least its dragged height, and any room the graph's shape leaves. */
	.table-room {
		flex: 1 0 0;
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	/* A strip over the table's top border that drags it taller or shorter. */
	.divider {
		flex: none;
		height: 7px;
		margin: 0 0 -4px;
		position: relative;
		z-index: 1;
		cursor: row-resize;
		touch-action: none;
	}
	.divider:hover,
	.divider:focus-visible {
		background: linear-gradient(to bottom, transparent 3px, var(--accent) 3px, var(--accent) 5px, transparent 5px);
		outline: none;
	}
</style>
