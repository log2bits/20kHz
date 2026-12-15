<script lang="ts">
	// The app: the sidebar of workspaces, the one picked, and the status line under it. The
	// workspaces that show one kind of product sit in the frame with the kind tabs.
	import Sidebar, { KIND_WORKSPACES, type Workspace } from './shell/Sidebar.svelte';
	import KindFrame from './shell/KindFrame.svelte';
	import LibraryDock, { type LibraryView } from './library/LibraryDock.svelte';
	import CurvesView from './graph/CurvesView.svelte';
	import EqWorkspace from './eq/EqWorkspace.svelte';
	import { DEFAULT_SHOWN, type ShownLines } from './eq/eqLines';
	import MeasureWorkspace from './measure/MeasureWorkspace.svelte';
	import { Measurer } from '../lib/measure/measurer.svelte';
	import DigitizeWorkspace from './digitize/DigitizeWorkspace.svelte';
	import UpdatesWorkspace from './updates/UpdatesWorkspace.svelte';
	import { Digitizer } from '../lib/digitize/digitizer.svelte';
	import { Preview } from './library/preview.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from '../lib/core';
	import { loadCatalog } from '../lib/catalog';
	import { Library } from '../lib/library.svelte';
	import { Sources } from '../lib/sources.svelte';
	import { DEFAULT_PROFILE, Setup } from '../lib/setup.svelte';
	import { Studio } from '../lib/studio.svelte';
	import { deviceMode } from '../lib/deviceMode.svelte';
	import { graphScale, type GraphScale } from '../lib/graphScale.svelte';
	import { MODE_OF_KIND } from './library/results';
	import { Workspaces } from '../lib/workspaces.svelte';
	import { Player, type PlayingEq } from '../lib/audio/player.svelte';
	import BlindCompare from './eq/BlindCompare.svelte';
	import { Presets } from '../lib/presets.svelte';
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
	// The vs choice and the kind in use follow each other. Picking a kind's DF switches to that
	// kind, and switching kind while on a DF moves to the new kind's DF. Speakers have nothing to
	// draw against but raw.
	$effect(() => {
		const kind = graphScale.dfKind;
		if (kind) untrack(() => deviceMode.deviceKind !== kind && workspaces.switchTo(MODE_OF_KIND[kind]));
	});
	// Leaving Speakers puts back the scale headphones had, so an upload first read as a speaker
	// and then moved to a headphone doesn't leave the graph on raw.
	let scaleBeforeSpeakers: GraphScale | null = null;
	$effect(() => {
		const kind = deviceMode.deviceKind;
		untrack(() => {
			if (kind === 'speaker') {
				if (graphScale.current !== 'raw') scaleBeforeSpeakers = graphScale.current;
				graphScale.set('raw');
				return;
			}
			const back = scaleBeforeSpeakers;
			scaleBeforeSpeakers = null;
			if (back && graphScale.current === 'raw') graphScale.set(back === 'over_ear' || back === 'iem' ? kind : back);
			else if (graphScale.dfKind && graphScale.dfKind !== kind) graphScale.set(kind);
		});
	});
	// Only Preference aims the EQ across kinds, so leaving it lets go of a target of the other
	// kind. Staying, the gap between the kinds' middles the target is moved by may change.
	$effect(() => {
		void graphScale.current;
		untrack(() => {
			const target = library.target;
			if (target && !library.aimable(target)) library.setEq({ targetId: null });
			else library.sync();
		});
	});
	// Vs preference draws every kind against its own middle, in one band whose spread is theirs
	// averaged, so each kind's bounds go on.
	$effect(() => {
		if (graphScale.current !== 'preference' || sources.database.status !== 'ready') return;
		untrack(() => {
			for (const category of ['headphones', 'iem'] as const) sources.addPreferenceBounds(category);
		});
	});
	const player = new Player();
	const measurer = new Measurer(() => player.pause());
	const digitizer = new Digitizer();
	const presets = new Presets();
	const myGear = new MyGear();
	const gearControl = provideGear(new GearControl(myGear, library, sources, workspaces, presets));
	const editor = new PresetEditor(presets, studio, setup, library, sources, myGear);
	const goals = new GoalChoices(library, sources);
	const history = new History(studio, setup, library, editor);
	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];
	/** The Blind ranking button, while Blind ranking is open beside it. */
	let blindAnchor = $state<Element | null>(null);
	/** The preset picked when Blind ranking started, which it unpicks while it plays. */
	let blindStepAside = $state.raw<{ id: string | null } | null>(null);
	let showingPerformance = $state(false);
	/** What blind compare plays, which takes over from the picked preset while it's open. */
	let blindEq = $state.raw<PlayingEq | null>(null);

	let workspace = $state<Workspace>('curves');
	/** The EQ graph's extra lines, kept while switching workspaces. */
	let eqShown = $state<ShownLines>(structuredClone(DEFAULT_SHOWN));
	/** The Measure graph's smoothing and distortion lines, kept while switching workspaces. */
	let measureSmoothing = $state(12);
	let measureDistortion = $state(false);
	/** The library search, and whether it shows the database or what's on the graph, kept while switching workspaces. */
	let query = $state('');
	let libraryView = $state<LibraryView>('database');
	/** The curve under the pointer in the Library's list or the graph's key. */
	let hoveredCurve = $state<string | null>(null);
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
	void sources.myFiles.restore();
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
		void deviceMode.current;
		untrack(() => preview.modeChanged());
	});

	const status = $derived(loadFailed || library.error);

	/** The EQ picked on the EQ screen as it plays, or what blind compare plays while it's open. */
	const pickedEq = $derived.by((): PlayingEq | null => {
		if (blindAnchor && blindEq) return blindEq;
		const heard = studio.heard;
		return heard && { key: presets.selectedId ?? 'studio', filters: $state.snapshot(heard.filters), preamp: heard.preamp };
	});

	// The player plays the picked EQ while EQ is on.
	$effect(() => {
		const playing = player.eqOn ? pickedEq : null;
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
			<KindFrame {workspaces} {library} {sources}>{@render shown()}</KindFrame>
		{:else}
			{@render shown()}
		{/if}
		<PresetKeys {editor} {player} />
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
				<LibraryDock {library} {sources} {preview} {workspaces} bind:query bind:view={libraryView} />
				<CurvesView {library} {sources} {preview} {workspaces} compensations={setup.compensations} bind:hoveredId={hoveredCurve} />
			{:else if workspace === 'eq'}
				<EqWorkspace {studio} {setup} {library} {sources} {workspaces} {player} {editor} {goals} bind:shown={eqShown} blank={blindStepAside !== null} onblind={(anchor) => (blindAnchor = anchor)} />
			{:else if workspace === 'digitize'}
				<DigitizeWorkspace {digitizer} {sources} />
			{:else if workspace === 'updates'}
				<UpdatesWorkspace database={sources.database} />
			{:else}
				<MeasureWorkspace {measurer} {sources} bind:smoothing={measureSmoothing} bind:showDistortion={measureDistortion} />
			{/if}
		</div>
	{/key}
{/snippet}

<CursorTooltip />
<svelte:window onkeydown={shortcuts} />

{#if showingPerformance}
	<PerformancePanel {player} {studio} {library} {workspace} onclose={() => (showingPerformance = false)} />
{/if}

{#if blindAnchor}
	<BlindCompare
		anchor={blindAnchor}
		presets={editor.list}
		{player}
		onplay={(eq) => (blindEq = eq)}
		onstart={() => (blindStepAside = { id: editor.stepAside() })}
		onclose={(pickedId) => {
			blindAnchor = null;
			blindEq = null;
			if (pickedId) editor.stepBack(pickedId);
			else if (blindStepAside) editor.stepBack(blindStepAside.id);
			blindStepAside = null;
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
		padding: 0 var(--inset);
		background: var(--surface-1);
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.error {
		color: var(--warning-text);
	}
</style>
