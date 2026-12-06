<script lang="ts">
	import SidePanel from './components/SidePanel.svelte';
	import GraphPanel from './components/GraphPanel.svelte';
	import TopBar from './components/top/TopBar.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from './lib/core';
	import { loadCatalog } from './lib/catalog';
	import { Library } from './lib/library.svelte';
	import { Sources } from './lib/sources.svelte';
	import { CUSTOM_PROFILE, Setup } from './lib/setup.svelte';
	import { STAGE_LABELS, Studio } from './lib/studio.svelte';
	import { deviceMode } from './lib/deviceMode.svelte';
	import { untrack } from 'svelte';

	const studio = new Studio();
	const setup = new Setup(studio);
	const library = new Library(studio, setup);
	const sources = new Sources(library, setup);
	let coreReady = $state(false);
	let loadFailed = $state('');
	let draggingFile = $state(false);
	let sideTab = $state<'curves' | 'eq'>('curves');

	/** Phones and tablets, which have only touch. The app is made for a mouse and a big screen,
	 *  so they get a note saying so instead. */
	const TOUCH_ONLY = '(pointer: coarse) and (hover: none)';
	const onPhone = typeof window !== 'undefined' && window.matchMedia(TOUCH_ONLY).matches;

	if (!onPhone) {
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
	}

	$effect(() => {
		// The mode's preference bounds go on the graph once the database is in.
		const category = deviceMode.category;
		if (sources.database.status === 'ready') untrack(() => sources.showPreferenceBounds(category));
	});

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

{#if onPhone}
	<div class="desktop-only">
		<h1>EQ Studio</h1>
		<p>EQ Studio is made for a computer, with a mouse and a big screen. Open this page on a desktop browser to use it.</p>
	</div>
{:else}
<div class="app">
	<TopBar {library} {sources} />

	<main>
		<div class="side-slot">
			{#if coreReady}
				<SidePanel {studio} {setup} {library} {sources} bind:tab={sideTab} />
			{:else}
				<p class="loading">{loadFailed ? 'The solver failed to load.' : 'Loading the solver...'}</p>
			{/if}
		</div>
		<div class="graph-slot"><GraphPanel {studio} {setup} {library} eqMode={eqMode && sideTab === 'eq'} /></div>
	</main>


	<footer>
		<span class="status" class:error={isError} aria-live="polite" title={statusLine}>
			<span class="dot" class:busy={isBusy}></span>{statusLine}
		</span>
		{#if totals}
			<span class="totals">{totals.products.toLocaleString('en-US')} products :: {totals.measurements.toLocaleString('en-US')} measurements</span>
		{/if}
	</footer>
</div>

{/if}

{#if draggingFile}
	<div class="drop-hint" aria-hidden="true">Drop to add the curve</div>
{/if}

<style>
	.desktop-only {
		min-height: 100dvh;
		display: grid;
		place-content: center;
		gap: 8px;
		padding: 16px;
		background: var(--background);
		color: var(--text);
		text-align: center;
	}
	.desktop-only h1 {
		margin: 0;
		font-size: var(--text-title);
	}
	.desktop-only p {
		max-width: 32ch;
		margin: 0;
		color: var(--muted);
	}
	/* The app fits the window and never scrolls as a page. Long lists scroll inside their card. */
	.app {
		height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	main {
		--side-width: 330px;
		flex: 1 1 0;
		min-height: 0;
		display: grid;
		grid-template-columns: var(--side-width) minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		align-items: start;
		gap: var(--space-layout);
		padding: var(--space-layout);
	}
	/* Each panel is only as tall as what's in it, up to the window, then its body scrolls. */
	.side-slot,
	.graph-slot {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		max-height: 100%;
		min-width: 0;
		min-height: 0;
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
		background: var(--header);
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
		main {
			flex: 1 0 auto;
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
			align-content: start;
		}
		.graph-slot {
			order: -1;
		}
		.totals {
			display: none;
		}
	}
</style>
