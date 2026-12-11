<script lang="ts">
	// The app: the sidebar of workspaces, the one picked, and the status line under it. The
	// workspaces that show one kind of product sit in the frame with the kind tabs.
	import Sidebar, { KIND_WORKSPACES, type Workspace } from './shell/Sidebar.svelte';
	import KindFrame from './shell/KindFrame.svelte';
	import LibraryDock from './library/LibraryDock.svelte';
	import CurvesView from './graph/CurvesView.svelte';
	import CompareWorkspace from './compare/CompareWorkspace.svelte';
	import EqWorkspace from './eq/EqWorkspace.svelte';
	import { DEFAULT_SHOWN, type ShownLines } from './eq/eqLines';
	import NodesWorkspace from './nodes/NodesWorkspace.svelte';
	import MeasureWorkspace from './measure/MeasureWorkspace.svelte';
	import { Measurer } from '../lib/measure/measurer.svelte';
	import DigitizeWorkspace from './digitize/DigitizeWorkspace.svelte';
	import UpdatesWorkspace from './updates/UpdatesWorkspace.svelte';
	import { Digitizer } from '../lib/digitize/digitizer.svelte';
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
	import { AudioGraph } from '../lib/audioGraph.svelte';
	import PresetKeys from './shell/PresetKeys.svelte';
	import { PresetEditor } from '../lib/presetEditor.svelte';
	import { MyGear } from '../lib/gear.svelte';
	import { GearControl, provideGear } from '../lib/gearControl.svelte';
	import { History } from '../lib/history.svelte';
	import { GoalChoices } from './eq/goalChoices.svelte';
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import CursorTooltip from './ui/CursorTooltip.svelte';
	import ContextMenu from './ui/ContextMenu.svelte';
	import PerformancePanel from './shell/PerformancePanel.svelte';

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
	const measurer = new Measurer(() => player.pause());
	const digitizer = new Digitizer();
	const presets = new Presets();
	const audioGraph = new AudioGraph();
	const myGear = new MyGear();
	const gearControl = provideGear(new GearControl(myGear, library, sources, workspaces, presets));
	const editor = new PresetEditor(presets, studio, setup, library, sources, myGear);
	const goals = new GoalChoices(library, sources);
	const history = new History(studio, setup, library, editor);
	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];
	let blindComparing = $state(false);
	let showingPerformance = $state(false);
	/** What blind compare plays, which takes over from the picked preset while it's open. */
	let blindEq = $state.raw<PlayingEq | null>(null);

	let workspace = $state<Workspace>('curves');
	/** The EQ graph's extra lines, kept while switching workspaces. */
	let eqShown = $state<ShownLines>(structuredClone(DEFAULT_SHOWN));
	/** The Measure graph's smoothing and distortion lines, kept while switching workspaces. */
	let measureSmoothing = $state(12);
	let measureDistortion = $state(false);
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
			// so the reference rig's DF can go on them for As measured.
			void sources.loadDatabase().then(() => workspaces.start());
			return loadCatalog().then((entries) => (sources.catalog = entries));
		})
		.catch((error) => (loadFailed = String(error)));

	void gearControl.restore();
	$effect(() => gearControl.saveOnChange());
	// Gear stays picked while the EQ works on it. Picking another headphone there leaves it.
	$effect(() => {
		const measurementId = library.eq.measurementId;
		untrack(() => {
			const picked = myGear.picked;
			if (picked && !myGear.loading && measurementId !== (myGear.curveIds[picked.id] ?? null)) gearControl.unpick();
		});
	});

	// The track list loads once for the whole app, since the EQ player and the Player node both play from it.
	void player.loadTracks();

	$effect(() => {
		// A preview from the other mode's search would be stale.
		void deviceMode.current;
		untrack(() => preview.clear());
	});

	const status = $derived(loadFailed || library.error);

	/** The EQ picked on the EQ screen as it plays, or what blind compare plays while it's open. */
	const pickedEq = $derived.by((): PlayingEq | null => {
		if (blindComparing && blindEq) return blindEq;
		const heard = studio.heard;
		return heard && { key: presets.selectedId ?? 'studio', filters: $state.snapshot(heard.filters), preamp: heard.preamp };
	});

	// The player goes the way the node graph sends it: through each EQ node in turn, which
	// stack as one longer chain of filters, and each gain node.
	$effect(() => {
		const path = audioGraph.playerPath;
		player.setRoute(path.reachesOutput ? path.gainDb : null);
		const parts = path.eqs.flatMap((presetId): PlayingEq[] => {
			if (presetId === null) return pickedEq ? [pickedEq] : [];
			const preset = presets.find(presetId);
			return preset ? [{ key: preset.id, filters: $state.snapshot(preset.filters), preamp: preset.preamp }] : [];
		});
		const playing =
			player.eqOn && parts.length > 0
				? { key: parts.map((part) => part.key).join('+'), filters: parts.flatMap((part) => part.filters), preamp: parts.reduce((sum, part) => sum + part.preamp, 0) }
				: null;
		player.setEq(playing);
		// The Measure tab's test signal can go through the same EQ.
		measurer.setEq(playing);
	});

	/** Ctrl+Z undoes and Ctrl+Shift+Z or Ctrl+Y redoes, except in a text box, which has its own.
	 *  Ctrl+Shift+D shows the performance panel. */
	function shortcuts(event: KeyboardEvent) {
		if (!(event.ctrlKey || event.metaKey)) return;
		const target = event.target;
		const typing = target instanceof HTMLElement && (target.isContentEditable || TYPING_TAGS.includes(target.tagName));
		if (event.code === 'KeyD' && event.shiftKey) showingPerformance = !showingPerformance;
		else if (typing) return;
		else if (event.code === 'KeyZ' && !event.shiftKey) history.undo();
		else if ((event.code === 'KeyZ' && event.shiftKey) || event.code === 'KeyY') history.redo();
		else return;
		event.preventDefault();
	}

	/** The app has its own right-click menus, so the browser's never shows, except in a text
	 *  box, where it has copy, paste and spelling. */
	function blockBrowserMenu(event: MouseEvent) {
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || TYPING_TAGS.includes(target.tagName))) return;
		event.preventDefault();
	}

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
	<Sidebar bind:workspace />
	<div class="main">
		{#if KIND_WORKSPACES.has(workspace)}
			<KindFrame {workspaces} {library} {sources} onmeasure={() => (workspace = 'measure')} oneq={() => (workspace = 'eq')}>{@render shown()}</KindFrame>
		{:else}
			{@render shown()}
		{/if}
		{#if workspace !== 'nodes'}
			<PresetKeys {editor} {player} />
		{/if}
		{#if status || draggingFile}
			<footer class:error={status !== ''}>
				<span>{status || 'Drop to add the file'}</span>
			</footer>
		{/if}
	</div>
</div>

{#snippet shown()}
	{#key workspace}
		<div class="body" in:fly={{ y: WORKSPACE_RISE_PX, duration: reducedMotion ? 0 : WORKSPACE_IN_MS, easing: cubicOut }}>
			{#if workspace === 'curves'}
				<LibraryDock {library} {sources} {preview} {workspaces} bind:query />
				<CurvesView {library} {sources} {preview} {player} {workspaces} compensations={setup.compensations} />
			{:else if workspace === 'compare'}
				<CompareWorkspace {library} {sources} {preview} {workspaces} {player} compensations={setup.compensations} onlibrary={() => (workspace = 'curves')} />
			{:else if workspace === 'eq'}
				<EqWorkspace {studio} {setup} {library} {sources} {workspaces} {player} {editor} {goals} bind:shown={eqShown} onopendb={() => (workspace = 'curves')} onblind={() => (blindComparing = true)} />
			{:else if workspace === 'digitize'}
				<DigitizeWorkspace {digitizer} {sources} onadded={() => (workspace = 'curves')} />
			{:else if workspace === 'updates'}
				<UpdatesWorkspace database={sources.database} />
			{:else if workspace === 'measure'}
				<MeasureWorkspace {measurer} {sources} bind:smoothing={measureSmoothing} bind:showDistortion={measureDistortion} />
			{:else}
				<NodesWorkspace {library} {sources} {studio} {setup} {goals} {audioGraph} {presets} {player} view={nodeView} onworkspace={(next) => (workspace = next)} />
			{/if}
		</div>
	{/key}
{/snippet}

<CursorTooltip />
<ContextMenu />
<svelte:window onkeydown={shortcuts} oncontextmenu={blockBrowserMenu} />

{#if showingPerformance}
	<PerformancePanel {player} {studio} {library} {workspace} onclose={() => (showingPerformance = false)} />
{/if}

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
		min-width: 0;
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
