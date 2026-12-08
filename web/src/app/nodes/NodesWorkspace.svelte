<script lang="ts">
	// The Nodes workspace: the same project as the Library and EQ drawn as a graph. Nodes to add on
	// the left, the canvas in the middle, and the picked node's settings on the right.
	import GraphPreview from './GraphPreview.svelte';
	import NodeCanvas from './NodeCanvas.svelte';
	import NodeInspector from './NodeInspector.svelte';
	import type { GoalChoices } from '../eq/goalChoices.svelte';
	import NodePalette from './NodePalette.svelte';
	import { removeStep } from './nodeActions';
	import { paletteGroups } from './paletteEntries';
	import { projectGraph, STEP_ORDER, type StepKind } from './projectGraph';
	import type { NodeView } from './nodeView.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	const PERCENT = 100;

	let {
		library,
		sources,
		studio,
		setup,
		goals,
		view,
		onworkspace,
		workspaces,
	}: { library: Library; sources: Sources; studio: Studio; setup: Setup; goals: GoalChoices; workspaces: Workspaces; view: NodeView; onworkspace: (workspace: 'curves' | 'eq') => void } = $props();

	let fileInput = $state<HTMLInputElement | null>(null);

	function isTarget(item: LibraryItem): boolean {
		if (item.id === library.eq.targetId) return true;
		return sources.searchEntries.find((entry) => entry.id === item.catalogId)?.kind === 'target';
	}

	const graph = $derived(
		projectGraph({
			library,
			isTarget,
			addedAdjusts: view.addedAdjusts,
			showEq: view.showEq,
			eq: {
				filters: studio.solution ? studio.solution.filters.filter((filter) => !isIdle(filter)).length : null,
				errorAfter: studio.report?.after_stats.error_sd_db ?? null,
				software: setup.profile?.name ?? null,
			},
		}),
	);
	const picked = $derived(graph.nodes.find((node) => node.id === view.pickedId));
	const pickedItem = $derived(picked?.itemId ? library.find(picked.itemId) : undefined);

	const groups = $derived(
		paletteGroups({
			library,
			sources,
			compensations: setup.compensations,
			item: pickedItem,
			pick: (id) => (view.pickedId = id),
			openCurves: () => onworkspace('curves'),
			pickFile: () => fileInput?.click(),
			addAdjust: (itemId) => view.addAdjust(itemId),
			showEq: () => (view.showEq = true),
		}),
	);

	function stepRemoved(itemId: string, step: StepKind) {
		if (step === 'adjust') view.forgetAdjust(itemId);
		view.pickedId = null;
	}

	/** Delete or Backspace takes the picked step out. Sources are removed from their settings. */
	function keyDown(event: KeyboardEvent) {
		if (event.key !== 'Delete' && event.key !== 'Backspace') return;
		if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
		if (!picked || !pickedItem || !(STEP_ORDER as string[]).includes(picked.kind)) return;
		const step = picked.kind as StepKind;
		removeStep(library, pickedItem, step);
		stepRemoved(pickedItem.id, step);
	}
</script>

<svelte:window onkeydown={keyDown} />

<NodePalette {groups} onswitch={(mode) => workspaces.switchTo(mode)} />
<main class="center">
	<div class="bar">
		<span>Same project as the Library and EQ, drawn as a graph</span>
		<span class="spacer"></span>
		<span class="quiet">{graph.nodes.length} nodes</span>
		<button class="text-button" title="Put every node back in its column and reset the zoom" onclick={() => view.tidy()}>Tidy</button>
		<span class="numbers quiet zoom">{Math.round(view.zoom * PERCENT)}%</span>
	</div>
	<div class="canvas">
		<NodeCanvas {graph} {view} />
		<GraphPreview {library} />
		{#if library.items.length === 0}
			<p class="empty">No curves yet. Add a measurement from the library's search, or a file, from the list on the left.</p>
		{/if}
	</div>
</main>
<NodeInspector node={picked} {library} {sources} {studio} {setup} {goals} compensations={setup.compensations} nodeCount={graph.nodes.length} onstepremoved={stepRemoved} onopeneq={() => onworkspace('eq')} onopendb={() => onworkspace('curves')} />
<input bind:this={fileInput} type="file" multiple hidden onchange={(event) => sources.addFiles(event.currentTarget.files ?? [])} />

<style>
	.center {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.bar {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 8px 0 16px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-quiet);
	}
	.spacer {
		flex: 1;
	}
	.quiet {
		color: var(--text-quiet);
	}
	.zoom {
		min-width: 40px;
		text-align: right;
	}
	.canvas {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 40%;
		transform: translateX(-50%);
		margin: 0;
		color: var(--text-quiet);
		pointer-events: none;
	}
</style>
