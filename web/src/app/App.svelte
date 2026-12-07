<script lang="ts">
	// The app in its new layout. The engine underneath is shared with the old one until this
	// one does everything it did.
	import Header, { type Workspace } from './shell/Header.svelte';
	import Toolbar from './shell/Toolbar.svelte';
	import LibraryDock from './library/LibraryDock.svelte';
	import CompareView from './graph/CompareView.svelte';
	import EqWorkspace from './eq/EqWorkspace.svelte';
	import { DEFAULT_SHOWN, type ShownLines } from './eq/eqLines';
	import NodesWorkspace from './nodes/NodesWorkspace.svelte';
	import { NodeView } from './nodes/nodeView.svelte';
	import { Preview } from './library/preview.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from '../lib/core';
	import { loadCatalog } from '../lib/catalog';
	import { Library } from '../lib/library.svelte';
	import { Sources } from '../lib/sources.svelte';
	import { CUSTOM_PROFILE, Setup } from '../lib/setup.svelte';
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

	let workspace = $state<Workspace>('compare');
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
			setup.chooseProfile(CUSTOM_PROFILE);
			void sources.loadDatabase();
			return loadCatalog().then((entries) => (sources.catalog = entries));
		})
		.catch((error) => (loadFailed = String(error)));

	$effect(() => {
		// The first mode's preference bounds go on the graph once the database is in.
		if (sources.database.status === 'ready') untrack(() => workspaces.start());
	});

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
	<Header bind:workspace />
	<Toolbar {workspace} {workspaces} bind:query />
	{#key workspace}
		<div class="body" in:fly={{ y: WORKSPACE_RISE_PX, duration: reducedMotion ? 0 : WORKSPACE_IN_MS, easing: cubicOut }}>
			{#if workspace === 'compare'}
				<LibraryDock {library} {sources} {preview} {workspaces} {query} />
				<CompareView {library} {sources} {preview} compensations={setup.compensations} />
			{:else if workspace === 'eq'}
				<EqWorkspace {studio} {setup} {library} {sources} bind:shown={eqShown} />
			{:else}
				<NodesWorkspace {library} {sources} {studio} {setup} view={nodeView} onworkspace={(next) => (workspace = next)} />
			{/if}
		</div>
	{/key}
	<footer class:error={status !== ''}>
		<span>{status || (draggingFile ? 'Drop to add the file' : 'Untitled project')}</span>
	</footer>
</div>

<style>
	.app {
		height: 100%;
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
		border-top: 1px solid var(--line-soft);
		color: var(--text-quiet);
		font-size: 12px;
	}
	.error {
		color: var(--warning-text);
	}
</style>
