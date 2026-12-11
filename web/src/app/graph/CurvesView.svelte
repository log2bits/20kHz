<script lang="ts">
	// The Library workspace's graph: every curve on the graph, a search preview over them, and a
	// key on the plot whose names open each curve's settings, as the table's names do.
	import type { Player } from '../../lib/audio/player.svelte';
	import Graph, { type GraphSpot, type KeyRow } from './Graph.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import { curveMenu } from './curveMenu';
	import CurveTable from './CurveTable.svelte';
	import GraphCorner from './GraphCorner.svelte';
	import { showInFrame } from '../shell/frameControls.svelte';
	import CurvePopover from './CurvePopover.svelte';
	import { drawingNotes } from './drawingNotes';
	import Popover from '../ui/Popover.svelte';
	import { BASE_DOMAIN_DB, compareScene, curveLooks, curveShapes, FAINT_OPACITY, fittedDomain, flatReference, lookFadingIn, preferenceBoundsOf, previewCurveIndex, type Hearing, type ShownPreview } from './scene';
	import { earShiftSmoothed, earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';
	import { EasedNumbers } from '../../lib/eased.svelte';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { DISPLAY_LABELS, nextDisplay, type Display, type Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { DeviceKind, NamedCurve } from '../../lib/types';
	import type { Preview } from '../library/preview.svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { untrack } from 'svelte';

	const RANGE_EASE_MS = 300;
	/** A new preview's lines fade in over this long, and its solid line eases over from the last
	 *  one, so sweeping down the list doesn't flicker. */
	const FADE_IN_MS = 120;
	const SOLID_EASE_MS = 180;
	const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const EMPTY_NOUNS: Record<DeviceKind, string> = { over_ear: 'a headphone', iem: 'an in-ear', speaker: 'a speaker' };
	/** A hidden curve's swatch stays, faint enough to read as off, so it can be clicked back on. */
	const HIDDEN_SWATCH_OPACITY = 0.18;
	const SWATCH_OPACITY: Record<Display, number> = { solid: 1, faint: FAINT_OPACITY, hidden: HIDDEN_SWATCH_OPACITY };
	/** The preview's curves sit back behind their average, so their swatch does too. */
	const DIMMED_PREVIEW_OPACITY = 0.35;
	const SETTINGS_WIDTH = 320;

	let {
		library,
		sources,
		preview,
		compensations,
		player,
		workspaces,
		table = true,
		hoveredId = $bindable(null),
	}: {
		library: Library;
		sources: Sources;
		preview: Preview;
		compensations: NamedCurve[];
		player: Player;
		workspaces: Workspaces;
		/** The curve table under the graph. Compare lists the curves in its side panel instead. */
		table?: boolean;
		/** The curve under the pointer in the key, the table or a side panel, drawn standing out. */
		hoveredId?: string | null;
	} = $props();

	/** Lines as most listeners hear them when that's on. Speakers have no ears to hear them with. */
	const hear = $derived.by((): Hearing => {
		const kind = deviceMode.headphoneKind;
		return earShiftSmoothing.on && kind ? (values) => earShiftSmoothed(values, kind) : (values) => values;
	});

	const notes = $derived(
		drawingNotes(
			library,
			library.items.filter((item) => library.shownAs(item) !== 'hidden'),
			earShiftSmoothing.on ? deviceMode.headphoneKind : null,
			deviceMode.drawsRaw || graphScale.measured,
			graphScale.versusPreference && preferenceBoundsOf(library) !== undefined,
		),
	);

	const appear = new Tween(0, { duration: reducedMotion ? 0 : FADE_IN_MS, easing: cubicOut });
	const solid = new Tween<number[]>([], { duration: reducedMotion ? 0 : SOLID_EASE_MS, easing: cubicOut });
	let lastKey: string | null = null;
	// New lines fade in, and the solid line eases over whenever it changes: to another preview's,
	// or to a measurement picked out and back.
	$effect(() => {
		const current = preview.shown;
		const key = current?.target.key ?? null;
		const newPreview = key !== lastKey;
		const easeFromLast = lastKey !== null;
		lastKey = key;
		if (!current) return;
		const picked = current.curves.curves.find(({ measurement }) => measurement !== null && measurement === preview.highlighted);
		const target = hear(picked?.values ?? current.curves.average);
		untrack(() => {
			if (newPreview) {
				void appear.set(0, { duration: 0 });
				void appear.set(1);
			}
			void solid.set(target, easeFromLast ? {} : { duration: 0 });
		});
	});

	const shown = $derived.by((): ShownPreview | null => {
		const current = preview.shown;
		if (!current) return null;
		return {
			name: current.target.name,
			curves: current.curves,
			solid: solid.current,
			appear: appear.current,
			highlighted: preview.highlighted,
			backdrop: preview.backdrop,
		};
	});
	// Picking a flat curve, changing a curve's settings or switching the scale eases the graph
	// over rather than jumping, and a new curve fades in.
	const REFERENCE = 'reference';
	const eased = new EasedNumbers();
	const looks = new EasedNumbers();
	$effect(() => {
		const reference = new Map([[REFERENCE, flatReference(library, hear)]]);
		untrack(() => eased.aim(reference));
	});
	const shapes = new EasedNumbers();
	$effect(() => {
		const targets = curveShapes(library, hear);
		untrack(() => shapes.aim(targets));
	});
	const backdrop = $derived(preview.shown ? preview.backdrop : null);
	$effect(() => {
		const targets = curveLooks(library, backdrop);
		untrack(() => looks.aim(targets, (_, target) => lookFadingIn(target)));
	});
	// The preview's lines are drawn one way or the other when they load, so a new scale loads them again.
	$effect(() => {
		void graphScale.current;
		untrack(() => preview.reload());
	});
	const scene = $derived(compareScene(library, shown, eased.current.get(REFERENCE) ?? flatReference(library, hear), shapes.current, looks.current, hear));

	/** A click on a preview's line opens that product, or picks out that measurement. Anything
	 *  else lets a picked measurement go and picks a curve on the graph, or nothing. */
	/** Right-click on a curve's key row or its line opens its menu, with its settings beside the key row. */
	function openMenu(event: MouseEvent, spot: GraphSpot) {
		const id = spot.kind === 'key' ? spot.id : spot.kind === 'plot' ? spot.lineId : null;
		const item = library.find(id);
		if (!item) return;
		const row = compareElement?.querySelector(`[data-key-row="${item.id}"]`) ?? compareElement?.querySelector(`[data-item="${item.id}"]`);
		contextMenu.open(event, curveMenu(library, item, () => row && toggleSettings(item.id, row)));
	}

	function pick(id: string | null) {
		const index = previewCurveIndex(id);
		const curve = index === null ? undefined : preview.shown?.curves.curves[index];
		if (curve?.product) preview.selectProduct(curve.product);
		else if (curve?.measurement != null) preview.pickOut(curve.measurement);
		else {
			preview.letGo();
			library.selectedId = id && library.find(id) ? id : null;
		}
	}
	/** Eases to a new range rather than jumping, since a preview can grow it on every hover. */
	const domain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		domain.target = fittedDomain(scene);
	});
	/** The curves this mode draws, then the search preview's lines, which come and go. */
	const keyRows = $derived.by((): KeyRow[] => {
		const curves = library.items.filter((item) => library.inMode(item)).map((item): KeyRow => {
			const next = DISPLAY_LABELS[nextDisplay(item.display)].toLowerCase();
			return {
				id: item.id,
				name: item.name,
				color: library.colorOf(item),
				dashed: item.dashed || item.id === library.eq.targetId,
				band: item.kind === 'bounds',
				swatchOpacity: SWATCH_OPACITY[item.display],
				off: item.display === 'hidden',
				title: `${item.name}. Click the line for ${next}, or the name for its settings.`,
			};
		});
		return [...curves, ...previewKeyRows(shown)];
	});

	function previewKeyRows(previewing: ShownPreview | null): KeyRow[] {
		if (!previewing) return [];
		const solid = { color: 'var(--preview)', thick: true, passing: true };
		const { curves } = previewing;
		if (curves.curves.length === 1) {
			const [curve] = curves.curves;
			return [{ id: 'key-preview', name: previewing.name, note: curve.measurement === null ? '' : curve.label, ...solid }];
		}
		const highlighted = previewing.highlighted === null ? undefined : curves.curves.find(({ measurement }) => measurement === previewing.highlighted);
		const middle = highlighted ? { name: highlighted.label, note: 'measurement' } : { name: previewing.name, note: curves.middle ?? 'average' };
		return [
			{ id: 'key-preview', ...middle, ...solid },
			{ id: 'key-preview-each', name: curves.of, color: 'var(--preview)', swatchOpacity: DIMMED_PREVIEW_OPACITY, passing: true },
		];
	}

	let settingsId = $state<string | null>(null);
	let settingsAnchor = $state<Element | null>(null);
	let settingsOpen = $state(false);
	const settingsItem = $derived(library.items.find((item) => item.id === settingsId));
	// A table row sits low on the page, so its settings open above it, and a key row's beside it.
	const settingsSide = $derived(settingsAnchor?.closest('tr') ? 'above' : 'right');
	$effect(() => {
		if (!settingsOpen) settingsId = null;
	});
	// A curve that leaves, say moved to another workspace, takes its settings with it.
	$effect(() => {
		if (settingsOpen && !settingsItem) settingsOpen = false;
	});

	/** Opens a curve's settings beside its row, or closes them if they're already open there.
	 *  The preview's key rows aren't curves in the library, so they have none. */
	function toggleSettings(id: string, row: Element) {
		if (settingsOpen && settingsId === id && settingsAnchor === row) {
			settingsOpen = false;
			return;
		}
		if (!library.items.some((item) => item.id === id)) return;
		settingsId = id;
		settingsAnchor = row;
		settingsOpen = true;
	}

	let compareElement = $state<HTMLElement | null>(null);
	// A curve added with no DF opens its settings, where the DF is picked, beside its key row.
	$effect(() => {
		const id = library.settingsRequest;
		if (!id || !compareElement) return;
		const row = compareElement.querySelector(`[data-key-row="${id}"]`) ?? compareElement.querySelector(`[data-item="${id}"] td.name button`);
		if (!row) return;
		library.settingsRequest = null;
		settingsId = id;
		settingsAnchor = row;
		settingsOpen = true;
	});

	let plot = $state<HTMLDivElement | null>(null);
	showInFrame(corner);
	const title = $derived(library.items.length === 0 ? 'Nothing on the graph yet' : library.items.length === 1 ? `Showing ${library.items[0].name}` : `Comparing ${library.items.length} curves`);
</script>

{#snippet corner()}<GraphCorner {plot} {player} scaled filename={library.items.length === 1 ? library.items[0].name : '20kHz graph'} />{/snippet}

<main class="compare" bind:this={compareElement}>
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={scene.series}
		bands={scene.bands}
		yDomain={domain.current}
		regionNames="below"
		pickedId={library.selectedId}
		highlightId={hoveredId}
		onKeyHover={(id) => (hoveredId = id)}
		onKeyRemove={(id) => library.remove(id)}
		onPick={pick}
		{keyRows}
		openKeyId={settingsOpen ? settingsId : null}
		onKeySwatch={(id) => library.cycleDisplay(id)}
		onKeyName={toggleSettings}
		onContextMenu={openMenu}
		{notes}
		liveSpectrum={player.liveSpectrum}
		bind:plotElement={plot}
	/>
	{#if table}<CurveTable {library} {sources} bind:hoveredId openId={settingsOpen ? settingsId : null} onOpenSettings={toggleSettings} />{/if}
	<Popover bind:open={settingsOpen} anchor={settingsAnchor} side={settingsSide} label="Curve settings" width={SETTINGS_WIDTH}>
		{#if settingsItem}<CurvePopover item={settingsItem} {library} {sources} {compensations} {workspaces} />{/if}
	</Popover>
	{#if library.items.length === 0 && !shown}
		<p class="empty">{deviceMode.deviceKind ? `Hover ${EMPTY_NOUNS[deviceMode.deviceKind]} in the library to preview it here. Click + to add it.` : 'Drop a file here, or search for a target.'}</p>
	{/if}
</main>

<style>
	.compare {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 0 12px 0 0;
		overflow: hidden;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 45%;
		transform: translateX(-50%);
		margin: 0;
		color: var(--text-quiet);
	}
</style>
