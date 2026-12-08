<script lang="ts">
	// The app in its new layout. The engine underneath is shared with the old one until this
	// one does everything it did.
	import Rail, { type Workspace } from './shell/Rail.svelte';
	import LibraryDock from './library/LibraryDock.svelte';
	import CurvesView from './graph/CurvesView.svelte';
	import EqWorkspace from './eq/EqWorkspace.svelte';
	import { DEFAULT_SHOWN, type ShownLines } from './eq/eqLines';
	import NodesWorkspace from './nodes/NodesWorkspace.svelte';
	import { NodeView } from './nodes/nodeView.svelte';
	import { Preview } from './library/preview.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from '../lib/core';
	import { loadCatalog } from '../lib/catalog';
	import { Library } from '../lib/library.svelte';
	import { Sources } from '../lib/sources.svelte';
	import { DEFAULT_PROFILE, Setup } from '../lib/setup.svelte';
	import { Studio } from '../lib/studio.svelte';
	import { deviceMode } from '../lib/deviceMode.svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';

	/** A workspace fades in, rising this far, as it's switched to. */
	const WORKSPACE_RISE_PX = 6;
	const WORKSPACE_IN_MS = 180;
	const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	import { Workspaces } from '../lib/workspaces.svelte';
	import { untrack } from 'svelte';

	const studio = new Studio();
	const setup = new Setup(studio);
	const library = new Library(studio, setup);
	const sources = new Sources(library, setup);
	const preview = new Preview(sources);
	const workspaces = new Workspaces(library, sources);
	const nodeView = new NodeView();

	let workspace = $state<Workspace>('curves');
	/** The EQ graph's extra lines, kept while switching workspaces. */
	let eqShown = $state<ShownLines>(structuredClone(DEFAULT_SHOWN));
	/** The library search, kept while switching workspaces. */
	let query = $state('');
	let loadFailed = $state('');
	let draggingFile = $state(false);

	loadCore()
		.then(() => {
			setup.profiles = builtinProfiles();
			setup.compensations = builtinCompensations();
			setup.chooseProfile(DEFAULT_PROFILE);
			// The first mode's preference bounds wait for the database's DFs and rig conversions,
			// so the reference rig's DF can go on them for Raw.
			void sources.loadDatabase().then(() => workspaces.start());
			return loadCatalog().then((entries) => (sources.catalog = entries));
		})
		.catch((error) => (loadFailed = String(error)));

	$effect(() => {
		// A preview from the other mode's search would be stale.
		void deviceMode.current;
		untrack(() => preview.clear());
	});

	const status = $derived(loadFailed || library.error);

	function hasFiles(event: DragEvent): boolean {
		return event.dataTransfer?.types.includes('Files') ?? false;
	}

	function drop(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		draggingFile = false;
		void sources.addFiles([...(event.dataTransfer?.files ?? [])]);
	}
</script>

<div
	class="app"
	role="application"
	ondragover={(event) => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		draggingFile = true;
	}}
	ondragleave={(event) => {
		if (event.relatedTarget === null) draggingFile = false;
	}}
	ondrop={drop}
>
	<Rail bind:workspace />
	<div class="main">
		{#key workspace}
			<div class="body" in:fly={{ y: WORKSPACE_RISE_PX, duration: reducedMotion ? 0 : WORKSPACE_IN_MS, easing: cubicOut }}>
				{#if workspace === 'curves'}
					<LibraryDock {library} {sources} {preview} {workspaces} bind:query />
					<CurvesView {library} {sources} {preview} compensations={setup.compensations} />
				{:else if workspace === 'eq'}
					<EqWorkspace {studio} {setup} {library} {sources} {workspaces} bind:shown={eqShown} onopendb={() => (workspace = 'curves')} />
				{:else}
					<NodesWorkspace {library} {sources} {studio} {setup} {workspaces} view={nodeView} onworkspace={(next) => (workspace = next)} />
				{/if}
			</div>
		{/key}
		<footer class:error={status !== ''}>
			<span>{status || (draggingFile ? 'Drop to add the file' : 'Untitled project')}</span>
		</footer>
	</div>
</div>

<style>
	.app {
		height: 100%;
		display: flex;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.body {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	footer {
		height: var(--status-height);
		flex: none;
		display: flex;
		align-items: center;
		padding: 0 10px;
		background: var(--surface-1);
		color: var(--text-quiet);
		font-size: 12px;
	}
	.error {
		color: var(--warning-text);
	}
</style>
