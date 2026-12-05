<script lang="ts">
	import CurvesPanel from './components/curves/CurvesPanel.svelte';
	import EqPanel from './components/eq/EqPanel.svelte';
	import GraphPanel from './components/GraphPanel.svelte';
	import TopBar from './components/top/TopBar.svelte';
	import Segmented from './ui/Segmented.svelte';
	import { viewport } from './lib/viewport.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from './lib/core';
	import { loadCatalog } from './lib/catalog';
	import { Library } from './lib/library.svelte';
	import { Sources } from './lib/sources.svelte';
	import { CUSTOM_PROFILE, Setup } from './lib/setup.svelte';
	import { STAGE_LABELS, Studio } from './lib/studio.svelte';

	const studio = new Studio();
	const setup = new Setup(studio);
	const library = new Library(studio, setup);
	const sources = new Sources(library, setup);
	let coreReady = $state(false);
	let loadFailed = $state('');
	let draggingFile = $state(false);
	let eqCollapsed = $state(false);

	/** Phones show the graph, then one panel at a time. */
	type PhoneTab = 'curves' | 'eq';
	const PHONE_TABS: { value: PhoneTab; label: string }[] = [
		{ value: 'curves', label: 'Curves' },
		{ value: 'eq', label: 'EQ' },
	];
	let phoneTab = $state<PhoneTab>('curves');

	loadCore()
		.then(() => {
			setup.profiles = builtinProfiles();
			setup.compensations = builtinCompensations();
			setup.chooseProfile(CUSTOM_PROFILE);
			coreReady = true;
			void sources.loadDatabase();
			return loadCatalog().then((entries) => (sources.catalog = entries));
		})
		.catch((error) => (loadFailed = String(error)));

	/** The filters only show while a curve is being EQ'd. */
	const eqMode = $derived(library.eq.measurementId !== null);

	const statusLine = $derived.by(() => {
		if (loadFailed) return loadFailed;
		if (!coreReady) return 'Loading the solver...';
		if (!eqMode) return library.items.length === 0 ? 'Search or drop files to add curves.' : 'Click a line to pick its curve. The EQ panel fits filters.';
		const timing = studio.timing;
		switch (studio.status) {
			case 'waiting':
				return studio.message;
			case 'solving':
				return studio.shown && !studio.solvingQuietly ? `${STAGE_LABELS[studio.shown.stage]}...` : 'Solving...';
			case 'dragging':
				return 'Dragging. The filter is pinned where you put it, and the others refit around it.';
			case 'error':
				return studio.message;
			default:
				if (!timing) return '';
				return `Solved in ${timing.totalMs.toFixed(0)} ms :: first filters at ${timing.firstReportMs?.toFixed(0) ?? '-'} ms :: ${timing.reports} steps shown`;
		}
	});
	const isError = $derived(studio.status === 'error' || loadFailed !== '');
	const isBusy = $derived(eqMode && (studio.status === 'solving' || studio.status === 'dragging'));
	const totals = $derived(sources.database.totals);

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
		if (coreReady) sources.addFiles([...(event.dataTransfer?.files ?? [])]);
	}
</script>

<svelte:window ondragover={dragOver} ondragleave={(event) => event.relatedTarget === null && (draggingFile = false)} ondrop={drop} />

<div class="app">
	<TopBar {library} {sources} />

	<main class:eq-collapsed={eqCollapsed && !viewport.isPhone} data-tab={phoneTab}>
		<div class="slot curves-slot">
			{#if coreReady}
				<CurvesPanel {library} {sources} compensations={setup.compensations} />
			{:else}
				<p class="loading">{loadFailed ? 'The solver failed to load.' : 'Loading the solver...'}</p>
			{/if}
		</div>

		<div class="slot graph-slot"><GraphPanel {studio} {setup} {library} {eqMode} /></div>

		<div class="slot eq-slot">
			{#if coreReady}
				<EqPanel {studio} {setup} {library} {sources} collapsible={!viewport.isPhone} bind:collapsed={eqCollapsed} />
			{/if}
		</div>
	</main>

	{#if viewport.isPhone}
		<nav class="phone-tabs"><Segmented label="Show" stretch choices={PHONE_TABS} value={phoneTab} onchange={(tab) => (phoneTab = tab)} /></nav>
	{/if}

	<footer>
		<span class="status" class:error={isError} aria-live="polite" title={statusLine}>
			<span class="dot" class:busy={isBusy}></span>{statusLine}
		</span>
		{#if totals}
			<span class="totals">{totals.products.toLocaleString('en-US')} products :: {totals.measurements.toLocaleString('en-US')} measurements</span>
		{/if}
	</footer>
</div>

{#if draggingFile}
	<div class="drop-hint" aria-hidden="true">Drop to add the curve</div>
{/if}

<style>
	/* The app fits the window and never scrolls as a page. Long lists scroll inside their card. */
	.app {
		height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	main {
		--curves-width: 270px;
		--eq-width: 320px;
		flex: 1 1 0;
		min-height: 0;
		display: grid;
		grid-template-columns: var(--curves-width) minmax(0, 1fr) var(--eq-width);
		grid-template-rows: minmax(0, 1fr);
		align-items: start;
		gap: var(--space-layout);
		padding: var(--space-layout);
	}
	main.eq-collapsed {
		--eq-width: var(--row);
	}
	/* On a wide window the slots are only there for phones, so their panels sit in the grid. */
	.slot {
		display: contents;
	}
	/* Each panel is only as tall as what's in it, up to the window, then its body scrolls. */
	.slot > :global(.panel) {
		max-height: 100%;
	}
	.loading {
		padding: var(--pad);
		color: var(--faint);
	}
	footer {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		height: var(--row);
		padding: 0 var(--space-layout);
		border-top: 1px solid var(--line);
		background: var(--background-a);
		font-size: var(--text-small);
		color: var(--faint);
	}
	.status {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.status.error {
		color: var(--danger);
	}
	.dot {
		flex: none;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		corner-shape: round;
		background: var(--series-1);
	}
	.dot.busy {
		background: var(--locked);
	}
	.status.error .dot {
		background: var(--danger);
	}
	.totals {
		margin-left: auto;
		white-space: nowrap;
	}
	.drop-hint {
		position: fixed;
		inset: 12px;
		display: grid;
		place-items: center;
		border: 2px dashed var(--accent);
		border-radius: 12px;
		background: color-mix(in srgb, var(--background) 85%, transparent);
		color: var(--text);
		font-size: var(--text-title);
		pointer-events: none;
		z-index: 10;
	}
	/* Narrow windows stack the cards and scroll as a page, graph first. */
	@media (max-width: 800px) {
		.app {
			height: auto;
			min-height: 100dvh;
		}
		main,
		main.eq-collapsed {
			flex: 1 0 auto;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
			align-content: start;
		}
		.slot {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
		}
		.graph-slot {
			order: -1;
		}
		main[data-tab='eq'] .curves-slot,
		main[data-tab='curves'] .eq-slot {
			display: none;
		}
		/* The tabs stay at the bottom of the screen while the page scrolls. */
		.phone-tabs {
			position: sticky;
			bottom: 0;
			z-index: 5;
			display: grid;
			padding: var(--pad) var(--space-layout);
			border-top: 1px solid var(--line);
			background: var(--background-a);
			--field: var(--background-b);
		}
		.totals {
			display: none;
		}
	}
</style>
