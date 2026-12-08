<script lang="ts">
	// The app: the rail of workspaces, the one picked, and the status line under it.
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
	import { Workspaces } from '../lib/workspaces.svelte';
	import { Player, type PlayingEq } from '../lib/audio/player.svelte';
	import BlindCompare from './eq/BlindCompare.svelte';
	import { Presets } from '../lib/presets.svelte';
	import PlayerBar, { type PlayingPreset } from './shell/PlayerBar.svelte';
	import PresetKeys from './shell/PresetKeys.svelte';
	import { PresetEditor } from '../lib/presetEditor.svelte';
	import { GoalChoices } from './eq/goalChoices.svelte';
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';

	/** A workspace fades in, rising this far, as it's switched to. */
	const WORKSPACE_RISE_PX = 6;
	const WORKSPACE_IN_MS = 180;
	const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const studio = new Studio();
	const setup = new Setup(studio);
	const library = new Library(studio, setup);
	const sources = new Sources(library, setup);
	const preview = new Preview(sources);
	const workspaces = new Workspaces(library, sources);
	const nodeView = new NodeView();
	const player = new Player();
	const presets = new Presets();
	const editor = new PresetEditor(presets, studio, setup, library);
	const goals = new GoalChoices(library, sources);
	let blindComparing = $state(false);
	/** What blind compare plays, which takes over from the picked preset while it's open. */
	let blindEq = $state.raw<PlayingEq | null>(null);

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

	$effect(() => {
		const heard = studio.heard;
		if (blindComparing && blindEq) {
			player.setEq(blindEq);
			return;
		}
		player.setEq(player.eqOn && heard ? { key: presets.selectedId ?? 'studio', filters: $state.snapshot(heard.filters), preamp: heard.preamp } : null);
	});
	const playingPreset = $derived.by((): PlayingPreset | null => {
		// Naming what plays would give the blind compare away.
		if (blindComparing) return { name: 'Blind compare', number: null, previous: null, next: null };
		const selected = presets.selected;
		if (!selected || !studio.heard) return null;
		const at = editor.list.findIndex((preset) => preset.id === selected.id);
		const canStep = editor.list.length > 1;
		return { name: selected.name, number: at >= 0 && at < 9 ? at + 1 : null, previous: canStep ? () => editor.step(-1) : null, next: canStep ? () => editor.step(1) : null };
	});

	const isSound = (file: File) => file.type.startsWith('audio/');

	function hasFiles(event: DragEvent): boolean {
		return event.dataTransfer?.types.includes('Files') ?? false;
	}

	function drop(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		draggingFile = false;
		const files = [...(event.dataTransfer?.files ?? [])];
		void player.addFiles(files.filter(isSound));
		void sources.addFiles(files.filter((file) => !isSound(file)));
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
					<CurvesView {library} {sources} {preview} {player} compensations={setup.compensations} />
				{:else if workspace === 'eq'}
					<EqWorkspace {studio} {setup} {library} {sources} {workspaces} {player} {editor} {goals} bind:shown={eqShown} onopendb={() => (workspace = 'curves')} onblind={() => (blindComparing = true)} />
				{:else}
					<NodesWorkspace {library} {sources} {studio} {setup} {goals} {workspaces} view={nodeView} onworkspace={(next) => (workspace = next)} />
				{/if}
			</div>
		{/key}
		{#if workspace !== 'nodes'}
			<PlayerBar {player} preset={playingPreset} />
			<PresetKeys {editor} {player} />
		{/if}
		{#if status || draggingFile}
			<footer class:error={status !== ''}>
				<span>{status || 'Drop to add the file'}</span>
			</footer>
		{/if}
	</div>
</div>

{#if blindComparing}
	<BlindCompare
		presets={editor.list}
		{player}
		onplay={(eq) => (blindEq = eq)}
		onclose={(pickedId) => {
			blindComparing = false;
			blindEq = null;
			if (pickedId) editor.select(pickedId);
		}}
	/>
{/if}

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
		font-size: var(--size-small);
	}
	.error {
		color: var(--warning-text);
	}
</style>
