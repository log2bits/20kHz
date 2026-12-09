<script lang="ts">
	// The EQ workspace's graph: the target, the measurement with the EQ on, and a handle per
	// filter to drag. Clicking a handle opens its settings beside it, and clicking a row of the
	// key turns its line on or off.
	import Graph, { type DragPhase, type KeyRow } from '../graph/Graph.svelte';
	import GraphCorner from '../graph/GraphCorner.svelte';
	import FilterPopover from './FilterPopover.svelte';
	import { drawingNotes } from '../graph/drawingNotes';
	import { BASE_DOMAIN_DB, eqLines, eqSeriesId, fittedDomain, type ShownLines } from './eqLines';
	import { earShiftSmoothed, earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Hearing } from '../graph/scene';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import type { Library } from '../../lib/library.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';

	const RANGE_EASE_MS = 300;

	let { library, studio, setup, player, editor, shown = $bindable() }: { library: Library; studio: Studio; setup: Setup; player: Player; editor: PresetEditor; shown: ShownLines } = $props();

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
		return earShiftSmoothing.on && deviceMode.deviceKind && kind ? (values) => earShiftSmoothed(values, kind) : (values) => values;
	});
	const lines = $derived(eqLines(library, studio, shown, hear, !player.eqOn));
	const notes = $derived(
		drawingNotes(
			library,
			[library.measurement, library.target].filter((item) => item !== undefined),
			earShiftSmoothing.on && deviceMode.deviceKind ? library.earKind() : null,
			deviceMode.drawsRaw,
		),
	);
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

	let plot = $state<HTMLDivElement | null>(null);
	const title = $derived(library.measurement ? `${library.measurement.name} to ${library.target?.name ?? 'no target yet'}` : 'Nothing to EQ yet');

	function dragHandle(slot: number, phase: DragPhase, frequency: number, gain: number) {
		if (phase === 'start') heldDomain = domain.current;
		if (phase === 'end') heldDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}
</script>

{#snippet filterPopover(slot: number)}
	<FilterPopover {studio} filterSlot={slot} onremove={() => removeFilter(slot)} />
{/snippet}

<svelte:window onkeydown={keyDown} />

<div class="eq-graph">
	{#snippet corner()}<GraphCorner {plot} {player} filename={library.measurement ? `${library.measurement.name} EQ` : '20kHz EQ'} />{/snippet}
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
		{keyRows}
		onKeyName={toggleLine}
		{notes}
		{corner}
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
