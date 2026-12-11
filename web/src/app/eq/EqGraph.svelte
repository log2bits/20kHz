<script lang="ts">
	// The EQ workspace's graph: the target, the measurement with the EQ on, and a handle per
	// filter to drag. Clicking a handle opens its settings beside it, and clicking a row of the
	// key turns its line on or off.
	import Graph, { type DragPhase, type GraphSpot, type KeyRow } from '../graph/Graph.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import { TYPE_LABELS } from '../../lib/filterKnobs';
	import type { SlotType } from '../../lib/types';
	import FilterPopover from './FilterPopover.svelte';
	import { drawingNotes } from '../graph/drawingNotes';
	import { BASE_DOMAIN_DB, eqFrame, eqLines, eqSeriesId, fittedDomain, type ShownLines } from './eqLines';
	import { EasedNumbers } from '../../lib/eased.svelte';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { preferenceBoundsOf } from '../graph/scene';
	import { earShiftSmoothed, earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Hearing } from '../graph/scene';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import type { Library } from '../../lib/library.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import { Tween } from 'svelte/motion';
	import GraphCorner from '../graph/GraphCorner.svelte';
	import { showInFrame } from '../shell/frameControls.svelte';
	import { cubicOut } from 'svelte/easing';
	import { untrack } from 'svelte';

	const RANGE_EASE_MS = 300;
	/** As measured, the target reads the way the headphone's rig would measure it, not DF compensated. */
	const HEADPHONE_DF_NOTE = "Every line has the headphone's rig DF on";

	let {
		library,
		studio,
		setup,
		player,
		editor,
		shown = $bindable(),
	}: { library: Library; studio: Studio; setup: Setup; player: Player; editor: PresetEditor; shown: ShownLines } = $props();

	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

	/** Delete or Backspace removes the picked filter, unless a box is being typed in. */
	function keyDown(event: KeyboardEvent) {
		const slot = studio.selectedSlot;
		if (slot === null || (event.key !== 'Delete' && event.key !== 'Backspace')) return;
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || TYPING_TAGS.includes(target.tagName))) return;
		event.preventDefault();
		removeFilter(slot);
	}

	function removeFilter(slot: number) {
		studio.selectedSlot = null;
		setup.removeFilter(slot);
	}

	/** The ears are the EQ'd headphone's, as for what the EQ fits. */
	const hear = $derived.by((): Hearing => {
		const kind = library.earKind();
		return earShiftSmoothing.on && kind ? (values) => earShiftSmoothed(values, kind) : (values) => values;
	});
	// Switching the scale eases the curves over to it.
	const frame = new EasedNumbers();
	$effect(() => {
		const targets = eqFrame(library, hear);
		untrack(() => frame.aim(targets));
	});
	const lines = $derived(eqLines(library, studio, shown, hear, frame.current, !player.eqOn));
	const notes = $derived.by(() => {
		const measurement = library.measurement;
		const notes = drawingNotes(
			library,
			[measurement, library.target].filter((item) => item !== undefined),
			earShiftSmoothing.on ? library.earKind() : null,
			deviceMode.drawsRaw,
			graphScale.versusPreference && preferenceBoundsOf(library) !== undefined,
		);
		return graphScale.measured && measurement ? [HEADPHONE_DF_NOTE, ...notes.slice(1)] : notes;
	});
	/** Held while a handle is dragged, so the scale doesn't move under the pointer. */
	let heldDomain = $state<[number, number] | null>(null);
	const domain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		domain.target = heldDomain ?? fittedDomain(lines);
	});

	const keyRows = $derived(
		lines.rows.map((row): KeyRow => {
			const on = shown.lines[row.key];
			return { id: eqSeriesId(row.key), name: row.name, note: row.note, color: row.color, dashed: row.dashed, thick: row.thick, band: row.band, off: !on, title: `${row.title}. ${on ? 'Shown, click to hide' : 'Hidden, click to show'}` };
		}),
	);

	function toggleLine(id: string) {
		const row = lines.rows.find((each) => eqSeriesId(each.key) === id);
		if (row) shown = { ...shown, lines: { ...shown.lines, [row.key]: !shown.lines[row.key] } };
	}

	const title = $derived(library.measurement ? `${library.measurement.name} to ${library.target?.name ?? 'no target yet'}` : 'Nothing to EQ yet');

	/** Right-click: a filter's type, pin, reset and remove; on open graph, a filter there and
	 *  the EQ-wide actions; on a key row, showing or hiding its line. */
	function openMenu(event: MouseEvent, spot: GraphSpot) {
		if (spot.kind === 'key') {
			const row = lines.rows.find((each) => eqSeriesId(each.key) === spot.id);
			if (row) contextMenu.open(event, [[{ label: shown.lines[row.key] ? `Hide ${row.name}` : `Show ${row.name}`, run: () => toggleLine(spot.id) }]]);
			return;
		}
		if (spot.kind === 'handle') {
			const slot = spot.slot;
			const filter = studio.shown?.filters[slot];
			if (!filter) return;
			studio.selectedSlot = slot;
			const types = studio.inputs.profile?.type_choices ?? [];
			contextMenu.open(event, [
				types.length > 1 ? types.map((type) => ({ label: TYPE_LABELS[type], checked: filter.type === type, run: () => studio.setSlotType(slot, type as SlotType) })) : [],
				[
					{ label: studio.isLocked(slot) ? 'Unpin' : 'Pin', run: () => studio.togglePin(slot) },
					{ label: 'Reset to 0 dB', run: () => studio.resetFilter(slot) },
				],
				[{ label: 'Remove', danger: true, run: () => removeFilter(slot) }],
			]);
			return;
		}
		const { frequency, gain } = spot;
		contextMenu.open(event, [
			[{ label: 'Add a filter here', disabled: !setup.profile, run: () => (studio.selectedSlot = setup.addFilter({ frequency, gain })) }],
			[
				{ label: 'Auto EQ', checked: studio.autoEq, run: () => studio.setAutoEq(!studio.autoEq) },
				{ label: 'Reset every filter', disabled: !studio.shown?.filters.some((filter) => !isIdle(filter)), run: () => studio.resetFilters() },
			],
		]);
	}

	function dragHandle(slot: number, phase: DragPhase, frequency: number, gain: number) {
		if (phase === 'start') heldDomain = domain.current;
		if (phase === 'end') heldDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}

	let plot = $state<HTMLDivElement | null>(null);
	showInFrame(corner);
</script>

{#snippet corner()}<GraphCorner {plot} {player} scaled filename={library.measurement ? `${library.measurement.name} EQ` : '20kHz EQ'} />{/snippet}

{#snippet filterPopover(slot: number)}
	<FilterPopover {studio} filterSlot={slot} onremove={() => removeFilter(slot)} />
{/snippet}

<svelte:window onkeydown={keyDown} />

<div class="eq-graph">
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={lines.series}
		bands={lines.bands}
		thinLines={lines.thinLines}
		handles={lines.handles}
		selectedSlot={studio.selectedSlot}
		yDomain={domain.current}
		regionNames="below"
		handlePopover={filterPopover}
		onHandleDrag={dragHandle}
		onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
		onSelect={(slot) => (studio.selectedSlot = slot)}
		onHandleDoubleClick={(slot) => studio.togglePin(slot)}
		onPlotClick={(frequency, gain) => setup.addFilter({ frequency, gain })}
		onContextMenu={openMenu}
		{keyRows}
		onKeyName={toggleLine}
		{notes}
		liveSpectrum={player.liveSpectrum}
		bind:plotElement={plot}
	/>
</div>

<style>
	/* The graph sits straight in the screen's column, so it can stop short of the filters and
	   leave the spare room below them. */
	.eq-graph {
		display: contents;
	}
</style>
