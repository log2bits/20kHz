<script lang="ts">
	import FilterEditor from './FilterEditor.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Graph, { type Band, type Handle, type Series, type ThinLine } from './Graph.svelte';
	import { RIG_NAMES } from '../lib/catalog';
	import { savePng, saveSvg } from '../lib/imageExport';
	import { DISPLAY_GRID, fillGaps, levelOf, resample, shift, subtract } from '../lib/curveMath';
	import { COLORS } from '../lib/plot';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { isLine, type Display, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import { viewport } from '../lib/viewport.svelte';
	import type { CurveMeta } from '../lib/types';

	/** The graph card. Comparing, it draws the curves. In EQ mode it adds the EQ's lines and
	 *  filter handles, and the picked filter's knobs float beside its handle. */
	let { studio, setup, library, sources, eqMode }: { studio: Studio; setup: Setup; library: Library; sources: Sources; eqMode: boolean } = $props();

	const PHONE_HEIGHT = 230;
	/** The main graph shows at least +-this much, so a flat EQ doesn't look like a big one. */
	const MIN_RANGE_DB = 6;
	const RANGE_PADDING_DB = 1.5;
	const RANGE_EASE_MS = 300;
	const AFTER_ID = 'after';
	const EQ_ID = 'eq';
	const SAVE_PANEL_ID = 'save-graph';
	let showSave = $state(false);

	let mainSvg = $state<SVGSVGElement | null>(null);
	/** The EQ's own lines on the main graph that are switched off. The EQ curve starts off. */
	let hiddenOverlays = $state<Set<string>>(new Set([EQ_ID]));

	const report = $derived(studio.report);
	const curves = $derived(studio.curves);
	/** The solver's grid. The main graph redraws everything on DISPLAY_GRID. */
	const solverFrequencies = $derived(report?.frequencies ?? studio.preview?.frequencies ?? []);
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	/** Without a target nothing is solved, and filters only move by hand. */
	const byHand = $derived(studio.request === null);
	const measurementItem = $derived(library.measurement);
	const measurementName = $derived(measurementItem?.name ?? 'Curves');

	/** The target's level from 200 Hz to 2 kHz, taken off the EQ's lines so they sit on the target as drawn. */
	const targetLevel = $derived(report ? levelOf(report.center, report.frequencies) : 0);

	/** Items come in lined up at 0 dB. The EQ's measurement moves to where the solver put it
	 *  against the target, so the after-EQ line starts from it. */
	function offsetFor(item: LibraryItem): number {
		if (!item.leveled || !report || item.id !== library.eq.measurementId) return 0;
		return levelOf(report.before, report.frequencies) - targetLevel;
	}
	const NOTHING = DISPLAY_GRID.map(() => NaN);
	/** A faint curve, like one that goes into an average, sits back behind the others. */
	const FAINT_OPACITY = 0.22;
	const opacityOf = (display: Display) => (display === 'faint' ? FAINT_OPACITY : 1);

	const placedItems = $derived(
		library.items.map((item) => {
			const processed = library.drawn.get(item.id) ?? { values: NOTHING };
			const offset = offsetFor(item);
			return {
				item,
				values: shift(processed.values, offset),
				upper: processed.upper && shift(processed.upper, offset),
				lower: processed.lower && shift(processed.lower, offset),
			};
		}),
	);

	const FLAT = DISPLAY_GRID.map(() => 0);
	/** The flat curve as drawn, taken off the other curves so it lies at 0 dB and they show
	 *  their difference from it. Eased like the range, so switching it slides the curves over. */
	const reference = new Tween<number[]>(FLAT, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		const flatItem = placedItems.find(({ item }) => item.id === library.flatId);
		reference.target = flatItem ? fillGaps(flatItem.values) : FLAT;
	});
	const relative = (values: number[]) => subtract(values, reference.current);

	const drawnItems = $derived(
		placedItems.map(({ item, values, upper, lower }) => ({
			item,
			values: relative(values),
			upper: upper && relative(upper),
			lower: lower && relative(lower),
		})),
	);

	const GOAL_BAND_ID = 'goal-spread';
	const mainBands = $derived.by((): Band[] => {
		const bands = drawnItems.flatMap(({ item, upper, lower }): Band[] =>
			upper && lower ? [{ id: item.id, upper, lower, color: library.colorOf(item), hidden: item.display === 'hidden', opacity: opacityOf(item.display) }] : [],
		);
		const goal = library.target;
		const spread = library.goalBand;
		if (goal && spread) {
			const color = library.colorOf(goal);
			bands.push({ id: GOAL_BAND_ID, upper: relative(spread.upper), lower: relative(spread.lower), color, hidden: goal.display === 'hidden', opacity: opacityOf(goal.display) });
		}
		return bands;
	});

	const mainSeries = $derived.by((): Series[] => {
		const series: Series[] = drawnItems.map(({ item, values }) => {
			const dashed = item.id === library.eq.targetId;
			const series: Series = { id: item.id, label: item.name, color: library.colorOf(item), values, dashed, width: dashed ? 2.2 : 2.6 };
			return { ...series, hidden: item.display === 'hidden', opacity: opacityOf(item.display) };
		});
		if (!eqMode) return series;
		if (curves && measurementItem) {
			const after = onDisplayGrid(curves.after);
			series.push({ id: AFTER_ID, label: 'After EQ', color: COLORS.after, values: relative(report ? shift(after, -targetLevel) : after), width: 3, hidden: hiddenOverlays.has(AFTER_ID) });
		}
		if (curves) series.push({ id: EQ_ID, label: 'EQ', color: COLORS.eq, values: onDisplayGrid(curves.eq), width: 2.4, hidden: hiddenOverlays.has(EQ_ID) });
		return series;
	});

	function toggleOverlay(id: string) {
		const next = new Set(hiddenOverlays);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		hiddenOverlays = next;
	}

	const shownFilters = $derived(eqMode ? (studio.shown?.filters ?? []) : []);
	const thinLines = $derived(
		(eqMode ? (curves?.filters ?? []) : []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })),
	);
	// After a solve, unused filters would all sit on top of each other at 0 dB. They're in the
	// table instead, where typing a gain brings one into play. The dragged one stays even if it
	// reaches 0 dB. Set by hand, they're spread out, so all of them show.
	const handles = $derived(
		shownFilters
			.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
			.filter((handle) => byHand || !isIdle(shownFilters[handle.slot]) || handle.slot === studio.selectedSlot),
	);
	/** The range that fits every curve, filter and handle on the main graph, with room to spare. */
	const fittedMainDomain = $derived.by((): [number, number] => {
		let low = -MIN_RANGE_DB;
		let high = MIN_RANGE_DB;
		const include = (value: number) => {
			if (!Number.isFinite(value)) return;
			low = Math.min(low, value - RANGE_PADDING_DB);
			high = Math.max(high, value + RANGE_PADDING_DB);
		};
		const shownValues = [
			...mainSeries.filter((series) => !series.hidden).map((series) => series.values),
			...mainBands.filter((band) => !band.hidden).flatMap((band) => [band.upper, band.lower]),
			...thinLines.map((thin) => thin.values),
		];
		for (const values of shownValues) values.forEach(include);
		handles.forEach((handle) => include(handle.gain));
		return [low, high];
	});
	/** Held while a handle is dragged, so the scale doesn't move under the pointer. */
	let heldMainDomain = $state<[number, number] | null>(null);
	/** Eases to each new range rather than jumping, since solves and settles change it in steps. */
	const mainDomain = new Tween<[number, number]>([-MIN_RANGE_DB, MIN_RANGE_DB], { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		mainDomain.target = heldMainDomain ?? fittedMainDomain;
	});

	function dragHandle(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number) {
		if (phase === 'start') heldMainDomain = mainDomain.current;
		if (phase === 'end') heldMainDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}

	/** Catalog entries that are targets or bounds, so the EQ button can tell them from headphones. */
	const targetEntryIds = $derived(new Set(sources.searchEntries.filter((entry) => entry.kind === 'target' || entry.kind === 'bounds').map((entry) => entry.id)));
	const looksLikeTarget = (item: LibraryItem) => item.kind === 'bounds' || (item.catalogId !== null && targetEntryIds.has(item.catalogId));

	/** What the EQ button would fit: the picked curve or the first headphone, toward the first target. */
	const eqPick = $derived.by(() => {
		const lines = library.items.filter(isLine);
		const picked = library.find(library.selectedId);
		const measurement = isLine(picked) && !looksLikeTarget(picked) ? picked : (lines.find((item) => !looksLikeTarget(item)) ?? lines[0]);
		if (!measurement) return null;
		const others = library.items.filter((item) => item.id !== measurement.id);
		return { measurement, target: others.find(looksLikeTarget) ?? others[0] ?? null };
	});

	function startEq() {
		if (eqPick) library.setEq({ measurementId: eqPick.measurement.id, targetId: eqPick.target?.id ?? null });
	}

	function creditFor(meta: CurveMeta): string {
		const parts = [meta.source && `from ${meta.source}`, meta.measurer && `by ${meta.measurer}`, meta.rig !== 'other' && `on a ${RIG_NAMES[meta.rig]}`];
		return parts.filter(Boolean).join(' :: ');
	}

	const target = $derived(library.target);
	const title = $derived.by(() => {
		if (eqMode && measurementItem) return `${measurementItem.name} -> ${target?.name ?? 'pick a target'}`;
		const count = library.items.length;
		if (count === 0) return 'Nothing on the graph yet';
		return count === 1 ? library.items[0].name : `Comparing ${count} curves`;
	});
	const flatItem = $derived(library.find(library.flatId));
	const subtitle = $derived.by(() => {
		if (eqMode && measurementItem) return creditFor(library.curveOf(measurementItem).meta);
		return flatItem ? `relative to c${flatItem.tag}` : '';
	});
	const showsPreamp = $derived(eqMode && report !== null && !!studio.inputs.profile?.preamp);

	function decibels(value: number): string {
		return `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`;
	}
</script>

{#snippet filterPopover(filterSlot: number)}
	<FilterEditor {studio} {setup} {filterSlot} />
{/snippet}

<section class="card graph-card" aria-label="Graph">
	<div class="title-row">
		<div class="titles">
			<strong>{title}</strong>
			{#if subtitle}<span class="subtitle" title={subtitle}>{subtitle}</span>{/if}
		</div>
		<div class="tools">
			{#if !eqMode && eqPick}
				<button class="start-eq" onclick={startEq} title="Fit an EQ that moves c{eqPick.measurement.tag} toward {eqPick.target ? `c${eqPick.target.tag}` : 'a target'}">
					<svg viewBox="0 0 18 12" aria-hidden="true"><path d="M1 10C5 10 6 2 9 2S13 10 17 10" /></svg>
					EQ c{eqPick.measurement.tag}{eqPick.target ? ` -> c${eqPick.target.tag}` : ''}
				</button>
			{/if}
			<button class="icon-button" popovertarget={SAVE_PANEL_ID} aria-expanded={showSave} aria-label="Save the graph as an image" title="Save as an image">
				<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" /></svg>
			</button>
			<FloatingPanel id={SAVE_PANEL_ID} title="Save the graph" width={200} bind:open={showSave}>
				<div class="save">
					<button onclick={() => mainSvg && saveSvg(mainSvg, measurementName)}>SVG</button>
					<button onclick={() => mainSvg && savePng(mainSvg, measurementName)}>PNG</button>
				</div>
			</FloatingPanel>
		</div>
	</div>

	<div class="plot-slot" class:phone={viewport.isPhone}>
		<Graph
			{title}
			frequencies={DISPLAY_GRID}
			series={mainSeries}
			bands={mainBands}
			{thinLines}
			{handles}
			selectedSlot={studio.selectedSlot}
			yDomain={mainDomain.current}
			showBandNames
			height={viewport.isPhone ? PHONE_HEIGHT : undefined}
			handlePopover={eqMode ? filterPopover : undefined}
			bind:svgElement={mainSvg}
			onHandleDrag={dragHandle}
			onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
			onSelect={(slot) => (studio.selectedSlot = slot)}
			onHandleDoubleClick={(slot) => studio.togglePin(slot)}
			pickedId={library.selectedId}
			onPick={(id) => (library.selectedId = library.find(id) ? id : null)}
		/>
	</div>

	<div class="toolbar">
		{#if eqMode}
			<div class="segmented" role="group" aria-label="Lines to draw">
				<button aria-pressed={!hiddenOverlays.has(AFTER_ID)} onclick={() => toggleOverlay(AFTER_ID)} title="The measurement with the EQ on">after EQ</button>
				<button aria-pressed={!hiddenOverlays.has(EQ_ID)} onclick={() => toggleOverlay(EQ_ID)} title="The EQ's own curve">EQ curve</button>
			</div>
			{#if target}
				<div class="segmented" role="group" aria-label="Fit the target">
					<button aria-pressed={!library.eq.withinError} onclick={() => library.setEq({ withinError: false })} title="Fit every bump of the target">fit exactly</button>
					<button aria-pressed={library.eq.withinError} onclick={() => library.setEq({ withinError: true })} title="Don't chase misses that look like the way measurements of one headphone disagree">within error</button>
				</div>
			{/if}
			{#if showsPreamp && report}
				<span class="readout push">preamp <span class="value">{decibels(report.preamp)}</span></span>
			{/if}
		{:else}
			{#if flatItem}
				<button class="chip" onclick={() => library.toggleFlat(flatItem.id)} title="Back to drawing every curve as measured">
					flat c{flatItem.tag}
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
				</button>
			{/if}
			<span class="hint push">click a line to pick its curve :: drag files in to add them</span>
		{/if}
	</div>
</section>

<style>
	/* The header and toolbar keep the card's padding. The plot between them runs to the card's
	   edges, so the card's border is the graph's only frame. */
	.graph-card {
		display: flex;
		flex-direction: column;
	}
	.title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: var(--card-padding);
		border-bottom: 1px solid var(--grid);
	}
	.titles {
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-width: 0;
		line-height: 1;
	}
	.titles strong {
		font-size: var(--text-title);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.subtitle {
		color: var(--faint);
		font-size: var(--text-small);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tools {
		flex: none;
		display: flex;
		gap: 4px;
	}
	.start-eq {
		display: flex;
		align-items: center;
		gap: 6px;
		height: var(--control-height);
		padding: 0 10px;
		border-color: var(--accent);
		background: var(--selected);
		color: var(--accent);
	}
	.start-eq svg {
		width: 12px;
		height: 10px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}
	.save {
		display: flex;
		gap: 6px;
	}
	.save button {
		flex: 1;
	}
	.plot-slot {
		flex: 1 1 0;
		min-height: 0;
	}
	.plot-slot.phone {
		flex: none;
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		padding: var(--card-padding);
		border-top: 1px solid var(--grid);
		font-size: var(--text-detail);
	}
	.push {
		margin-left: auto;
	}
	@media (max-width: 800px) {
		.hint {
			display: none;
		}
	}
	.hint,
	.readout {
		color: var(--faint);
	}
	.readout .value {
		color: var(--text);
	}
	.chip {
		display: flex;
		align-items: center;
		gap: 4px;
		height: 24px;
		padding: 0 8px;
		color: var(--text-secondary);
	}
	.chip svg {
		width: 10px;
		height: 10px;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}
</style>
