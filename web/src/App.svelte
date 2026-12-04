<script lang="ts">
	import CurvesTab from './components/CurvesTab.svelte';
	import ExportTab from './components/ExportTab.svelte';
	import FilterTable from './components/FilterTable.svelte';
	import GraphArea from './components/GraphArea.svelte';
	import ImportTab from './components/ImportTab.svelte';
	import ListenTab from './components/ListenTab.svelte';
	import SetupTab from './components/SetupTab.svelte';
	import TopBar from './components/TopBar.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from './lib/core';
	import { Setup } from './lib/setup.svelte';
	import { STAGE_LABELS, Studio } from './lib/studio.svelte';
	import { viewport } from './lib/viewport.svelte';

	type Tab = 'setup' | 'import' | 'curves' | 'listen' | 'export';
	const TAB_LABELS: Record<Tab, string> = { setup: 'Setup', import: 'Import', curves: 'Curves', listen: 'Listen', export: 'Export' };
	const TABS = Object.keys(TAB_LABELS) as Tab[];

	const studio = new Studio();
	const setup = new Setup(studio);
	let coreReady = $state(false);
	let loadFailed = $state('');
	let tab = $state<Tab>('setup');
	let draggingFile = $state(false);
	let sidePanel = $state<HTMLElement | null>(null);
	let graphColumn = $state<HTMLElement | null>(null);

	loadCore()
		.then(() => {
			setup.profiles = builtinProfiles();
			setup.compensations = builtinCompensations();
			coreReady = true;
		})
		.catch((error) => (loadFailed = String(error)));

	const statusLine = $derived.by(() => {
		if (loadFailed) return loadFailed;
		const timing = studio.timing;
		switch (studio.status) {
			case 'waiting':
				return studio.message || 'Open a measurement to start.';
			case 'solving':
				return studio.shown ? `${STAGE_LABELS[studio.shown.stage]}...` : 'Solving...';
			case 'dragging':
				return 'Dragging. The goal moves with your filter, and the others keep fitting the original.';
			case 'error':
				return studio.message;
			default:
				if (!timing) return '';
				return `Solved in ${timing.totalMs.toFixed(0)} ms, first filters at ${timing.firstReportMs?.toFixed(0) ?? '-'} ms, ${timing.reports} steps shown.`;
		}
	});

	function chooseTab(next: Tab) {
		tab = next;
		// On a phone the panel sits under the sticky graph and the filters, so jump to its top.
		if (viewport.isPhone && sidePanel && graphColumn) scrollTo({ top: sidePanel.offsetTop - graphColumn.offsetHeight });
	}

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
		if (coreReady) setup.loadFiles('measurement', [...(event.dataTransfer?.files ?? [])]);
	}
</script>

<svelte:window ondragover={dragOver} ondragleave={(event) => event.relatedTarget === null && (draggingFile = false)} ondrop={drop} />

<TopBar {setup} status={statusLine} isError={studio.status === 'error' || loadFailed !== ''} />

<main>
	<aside class="side" bind:this={sidePanel}>
		<nav class="tabs" aria-label="Panels">
			{#each TABS as option (option)}
				<button class:active={tab === option} aria-current={tab === option ? 'page' : undefined} onclick={() => chooseTab(option)}>{TAB_LABELS[option]}</button>
			{/each}
		</nav>
		<div class="panel">
			{#if !coreReady}
				<p class="muted">{loadFailed ? 'The solver failed to load.' : 'Loading the solver...'}</p>
			{:else if tab === 'setup'}
				<SetupTab {studio} {setup} />
			{:else if tab === 'import'}
				<ImportTab {studio} />
			{:else if tab === 'curves'}
				<CurvesTab {setup} />
			{:else if tab === 'listen'}
				<ListenTab />
			{:else}
				<ExportTab {studio} />
			{/if}
		</div>
	</aside>

	<div class="graph-column" bind:this={graphColumn}>
		<GraphArea {studio} />
	</div>

	<section class="filters" aria-label="Filters">
		<h2>EQ filters</h2>
		{#if setup.profile}
			<FilterTable {studio} {setup} />
		{:else}
			<p class="muted">Pick a device in Setup, or start a custom one, and the filters show up here.</p>
		{/if}
	</section>
</main>

{#if draggingFile}
	<div class="drop-hint" aria-hidden="true">Drop to open the measurement</div>
{/if}

<style>
	main {
		display: grid;
		grid-template-columns: minmax(340px, 420px) minmax(0, 1fr);
		grid-template-areas: 'side graph' 'side filters';
		grid-template-rows: auto 1fr;
		gap: 16px 20px;
		padding: 14px 16px;
		max-width: 1500px;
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
	.side {
		grid-area: side;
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
		background: rgb(26 26 25 / 0.85);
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
			padding: 0 12px 64px;
		}
		.graph-column {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--background);
			padding: 8px 0 6px;
			border-bottom: 1px solid var(--grid);
		}
		.side {
			background: none;
			border: none;
		}
		.tabs {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 5;
			background: var(--panel);
			border-top: 1px solid var(--border);
			border-bottom: none;
			padding-bottom: env(safe-area-inset-bottom);
		}
		.tabs button {
			padding: 12px 4px;
			border-bottom: none;
			border-top: 2px solid transparent;
		}
		.tabs button.active {
			border-top-color: var(--after);
		}
		.panel {
			padding: 4px 0;
		}
	}
</style>
