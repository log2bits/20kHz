<script lang="ts">
	// The EQ workspace's graph: the target, the measurement with the EQ on, and a handle per
	// filter to drag. Clicking a handle opens its settings beside it, and clicking a row of the
	// key turns its line on or off.
	import Graph, { type DragPhase, type KeyRow } from '../graph/Graph.svelte';
	import FilterPopover from './FilterPopover.svelte';
	import { drawingNotes } from '../graph/drawingNotes';
	import { BASE_DOMAIN_DB, eqFrame, eqLines, eqSeriesId, fittedDomain, type ShownLines } from './eqLines';
	import { EasedNumbers } from '../../lib/eased.svelte';
	import { graphScale } from '../../lib/graphScale.svelte';
	import { drawnAgainstPreference } from '../graph/scene';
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
	import FilterWindow from './FilterWindow.svelte';
	import Icon from '../ui/Icon.svelte';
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
		blank = false,
	}: { library: Library; studio: Studio; setup: Setup; player: Player; editor: PresetEditor; shown: ShownLines; blank?: boolean } = $props();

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
			drawnAgainstPreference(library),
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

	function dragHandle(slot: number, phase: DragPhase, frequency: number, gain: number) {
		if (phase === 'start') heldDomain = domain.current;
		if (phase === 'end') heldDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}

	let plot = $state<HTMLDivElement | null>(null);
	let filtersAnchor = $state<HTMLButtonElement | null>(null);
	let filtersOpen = $state(false);
	showInFrame(corner);
</script>

{#snippet corner()}<GraphCorner {plot} filename={library.measurement ? `${library.measurement.name} EQ` : '20kHz EQ'} before={filtersButton} />{/snippet}

{#snippet filtersButton()}
	<button bind:this={filtersAnchor} class="control" class:open={filtersOpen} aria-expanded={filtersOpen} title="The filters as a table, with the preamp" onclick={() => (filtersOpen = !filtersOpen)}>
		<Icon name="sliders" size={14} />Filters
	</button>
{/snippet}

<FilterWindow {studio} {setup} {player} anchor={filtersAnchor} bind:open={filtersOpen} />

{#snippet filterPopover(slot: number)}
	<FilterPopover {studio} filterSlot={slot} onremove={() => removeFilter(slot)} />
{/snippet}

<svelte:window onkeydown={keyDown} />

<!-- Blank but for the spectrum while Blind ranking plays, so nothing says which preset is heard. -->
<div class="eq-graph">
	<Graph
		{title}
		frequencies={DISPLAY_GRID}
		series={blank ? [] : lines.series}
		bands={blank ? [] : lines.bands}
		thinLines={blank ? [] : lines.thinLines}
		handles={blank ? [] : lines.handles}
		selectedSlot={studio.selectedSlot}
		yDomain={domain.current}
		handlePopover={filterPopover}
		onHandleDrag={dragHandle}
		onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
		onSelect={(slot) => (studio.selectedSlot = slot)}
		onPlotClick={(frequency, gain) => (blank ? null : setup.addFilter({ frequency, gain }))}
		keyRows={blank ? [] : keyRows}
		onKeyName={toggleLine}
		notes={blank ? [] : notes}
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
