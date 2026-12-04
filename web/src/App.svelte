<script lang="ts">
	import DeviceEditor from './components/DeviceEditor.svelte';
	import CurvesPanel from './components/CurvesPanel.svelte';
	import EqPanel from './components/EqPanel.svelte';
	import ExportTab from './components/ExportTab.svelte';
	import FilterTable from './components/FilterTable.svelte';
	import GraphArea from './components/GraphArea.svelte';
	import ImportTab from './components/ImportTab.svelte';
	import ListenTab from './components/ListenTab.svelte';
	import TopBar from './components/TopBar.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from './lib/core';
	import { loadCatalog } from './lib/catalog';
	import { Library } from './lib/library.svelte';
	import { DEFAULT_PROFILE, Setup } from './lib/setup.svelte';
	import { STAGE_LABELS, Studio } from './lib/studio.svelte';

	type Tab = 'device' | 'import' | 'export' | 'listen';
	const TAB_LABELS: Record<Tab, string> = { device: 'Device', import: 'Import', export: 'Export', listen: 'Listen' };
	const TABS = Object.keys(TAB_LABELS) as Tab[];

	const studio = new Studio();
	const setup = new Setup(studio);
	const library = new Library(studio, setup);
	let coreReady = $state(false);
	let loadFailed = $state('');
	let tab = $state<Tab>('device');
	let draggingFile = $state(false);
	/** The main graph fills the window below this. */
	let topBarHeight = $state(0);

	loadCore()
		.then(() => {
			setup.profiles = builtinProfiles();
			setup.compensations = builtinCompensations();
			setup.chooseProfile(DEFAULT_PROFILE);
			coreReady = true;
			return loadCatalog().then((entries) => (library.catalog = entries));
		})
		.catch((error) => (loadFailed = String(error)));

	const statusLine = $derived.by(() => {
		if (loadFailed) return loadFailed;
		const timing = studio.timing;
		switch (studio.status) {
			case 'waiting':
				return studio.message || 'Add a curve to start.';
			case 'solving':
				return studio.shown ? `${STAGE_LABELS[studio.shown.stage]}...` : 'Solving...';
			case 'dragging':
				return 'Dragging. The filter is pinned where you put it, and the others refit around it.';
			case 'error':
				return studio.message;
			default:
				if (!timing) return '';
				return `Solved in ${timing.totalMs.toFixed(0)} ms, first filters at ${timing.firstReportMs?.toFixed(0) ?? '-'} ms, ${timing.reports} steps shown.`;
		}
	});

	function hasFiles(event: DragEvent): boolean {
		return event.dataTransfer?.types.includes('Files') ?? false;
	}

	function dragOver(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		draggingFile = true;
	}

	function drop(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		draggingFile = false;
		if (coreReady) library.addFiles([...(event.dataTransfer?.files ?? [])]);
	}
</script>

<svelte:window ondragover={dragOver} ondragleave={(event) => event.relatedTarget === null && (draggingFile = false)} ondrop={drop} />

<div bind:clientHeight={topBarHeight}>
	<TopBar {library} status={statusLine} isError={studio.status === 'error' || loadFailed !== ''} />
</div>

<main style:--top-bar-height="{topBarHeight}px">
	<div class="side-column">
		{#if coreReady}
			<CurvesPanel {library} compensations={setup.compensations} />
			<EqPanel {studio} {library} />
		{:else}
			<p class="muted">{loadFailed ? 'The solver failed to load.' : 'Loading the solver...'}</p>
		{/if}
		{#if setup.loadError}<p class="load-error">{setup.loadError}</p>{/if}
	{#if coreReady && library.eq.enabled}
	<aside class="side">
		<nav class="tabs" aria-label="Panels">
			{#each TABS as option (option)}
				<button class:active={tab === option} aria-current={tab === option ? 'page' : undefined} onclick={() => (tab = option)}>{TAB_LABELS[option]}</button>
			{/each}
		</nav>
		<div class="panel">
			{#if tab === 'device'}
				<DeviceEditor {setup} />
			{:else if tab === 'import'}
				<ImportTab {studio} />
			{:else if tab === 'listen'}
				<ListenTab />
			{:else}
				<ExportTab {studio} />
			{/if}
		</div>
	</aside>
	{/if}
	</div>

	<div class="graph-column">
		<GraphArea {studio} {library} />
	</div>

	{#if library.eq.enabled}
		<section class="filters" aria-label="Filters">
			<h2>EQ filters</h2>
			{#if setup.profile}
				<FilterTable {studio} {setup} />
			{:else}
				<p class="muted">Pick a device under Device, or start a custom one, and the filters show up here.</p>
			{/if}
		</section>
	{/if}
</main>

{#if draggingFile}
	<div class="drop-hint" aria-hidden="true">Drop to add the curve</div>
{/if}

<style>
	/* Uses the whole window. The side column is a fixed width and the graph takes the rest. */
	main {
		--page-padding: 14px;
		--main-graph-min-height: 420px;
		display: grid;
		grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
		grid-template-areas: 'side graph' 'side filters';
		grid-template-rows: auto 1fr;
		gap: 16px 20px;
		padding: var(--page-padding) 16px;
		align-items: start;
	}
	.graph-column {
		grid-area: graph;
		min-width: 0;
	}
	.filters {
		grid-area: filters;
		min-width: 0;
	}
	.filters h2 {
		font-size: 15px;
		margin-bottom: 6px;
	}
	/* Stays in view with its own scroll while the graph column scrolls down to the filters. */
	.side-column {
		grid-area: side;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
		position: sticky;
		top: var(--page-padding);
		max-height: calc(100dvh - var(--page-padding) * 2);
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.load-error {
		color: var(--danger);
		margin: 0;
	}
	.side {
		min-width: 0;
		background: var(--panel);
		border: 1px solid var(--grid);
		border-radius: var(--radius);
	}
	.tabs {
		display: flex;
		border-bottom: 1px solid var(--grid);
	}
	.tabs button {
		flex: 1;
		background: transparent;
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		padding: 9px 4px;
		color: var(--text-secondary);
		font-size: 13px;
	}
	.tabs button.active {
		color: var(--text);
		border-bottom-color: var(--after);
	}
	.panel {
		padding: 14px;
	}
	.drop-hint {
		position: fixed;
		inset: 12px;
		display: grid;
		place-items: center;
		border: 2px dashed var(--after);
		border-radius: 12px;
		background: color-mix(in srgb, var(--background) 85%, transparent);
		color: var(--text);
		font-size: 18px;
		pointer-events: none;
		z-index: 10;
	}
	/* On a phone the graph sticks to the top and the tabs move to a bar at the bottom. */
	@media (max-width: 800px) {
		main {
			grid-template-columns: minmax(0, 1fr);
			grid-template-areas: 'graph' 'filters' 'side';
			grid-template-rows: auto;
			gap: 12px;
			padding: 0 12px 24px;
		}
		.side-column {
			position: static;
			max-height: none;
			overflow-y: visible;
		}
		.graph-column {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--background);
			padding: 8px 0 6px;
			border-bottom: 1px solid var(--grid);
		}
	}
</style>
