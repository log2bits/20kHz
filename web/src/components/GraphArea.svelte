<script lang="ts">
	import type { Snippet } from 'svelte';
	import Graph, { type Band, type Handle, type Series, type ThinLine } from './Graph.svelte';
	import { RIG_NAMES } from '../lib/catalog';
	import { savePng, saveSvg } from '../lib/imageExport';
	import { DISPLAY_GRID, fillGaps, levelOf, resample, shift, subtract } from '../lib/curveMath';
	import { COLORS } from '../lib/plot';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import type { Display, Library, LibraryItem } from '../lib/library.svelte';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import { viewport } from '../lib/viewport.svelte';
	import type { CurveMeta, ShapeStats } from '../lib/types';

	/** `belowMain` goes under the main graph, sharing the first screen with it. */
	let { studio, library, belowMain }: { studio: Studio; library: Library; belowMain?: Snippet } = $props();

	const PHONE_HEIGHT = 230;
	/** The main graph shows at least +-this much, so a flat EQ doesn't look like a big one. */
	const MIN_RANGE_DB = 6;
	const RANGE_PADDING_DB = 1.5;
	const RANGE_EASE_MS = 300;
	const AFTER_ID = 'after';
	const EQ_ID = 'eq';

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
			const series: Series = { id: item.id, label: item.name, color: library.colorOf(item), values, dashed, width: dashed ? 1.4 : 1.8 };
			return { ...series, hidden: item.display === 'hidden', opacity: opacityOf(item.display) };
		});
		if (curves && measurementItem) {
			const after = onDisplayGrid(curves.after);
			series.push({ id: AFTER_ID, label: 'After EQ', color: COLORS.after, values: relative(report ? shift(after, -targetLevel) : after), width: 2.1, hidden: hiddenOverlays.has(AFTER_ID) });
		}
		if (curves) series.push({ id: EQ_ID, label: 'EQ', color: COLORS.eq, values: onDisplayGrid(curves.eq), width: 1.6, hidden: hiddenOverlays.has(EQ_ID) });
		return series;
	});

	function toggleSeries(id: string) {
		const item = library.find(id);
		if (item) {
			library.cycleDisplay(id);
			return;
		}
		const next = new Set(hiddenOverlays);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		hiddenOverlays = next;
	}

	const shownFilters = $derived(studio.shown?.filters ?? []);
	const thinLines = $derived(
		(curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values: onDisplayGrid(values), highlighted: studio.selectedSlot === slot })),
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

	function compare(before: ShapeStats, after: ShapeStats): string {
		return `outside ${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%, error SD ${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`;
	}
	const mainStats = $derived.by(() => {
		if (library.items.length === 0) return 'Add curves on the left to draw them here.';
		if (!report) {
			if (shownFilters.length === 0) return 'Click a name below the graph to hide or show it. Pick a measurement and a target under the graph to fit an EQ.';
			return byHand ? 'No target yet, so filters only move by hand. Drag a number to move one, scroll on it to change Q.' : '';
		}
		return `${compare(report.before_stats, report.after_stats)}. Drag a number to pin a filter there, scroll on it to change Q.`;
	});

	function creditFor(meta: CurveMeta): string {
		const parts = [meta.source && `from ${meta.source}`, meta.measurer && `measured by ${meta.measurer}`, meta.rig !== 'other' && `on a ${RIG_NAMES[meta.rig]}`];
		const known = parts.filter(Boolean);
		return known.length > 0 ? `${meta.name}, ${known.join(', ')}` : `${meta.name}. Source and rig not set.`;
	}
	const credit = $derived(measurementItem ? creditFor(library.curveOf(measurementItem).meta) : '');
	const title = $derived(measurementItem ? `${measurementItem.name}, ${studio.inputs.profile?.name ?? ''}` : 'Frequency response');
</script>

{#snippet saveButtons()}
	<button onclick={() => mainSvg && saveSvg(mainSvg, measurementName)}>Save SVG</button>
	<button onclick={() => mainSvg && savePng(mainSvg, measurementName)}>Save PNG</button>
{/snippet}

{#snippet mainGraph(height?: number)}
	<Graph
		{title}
		stats={mainStats}
		{credit}
		frequencies={DISPLAY_GRID}
		series={mainSeries}
		bands={mainBands}
		{thinLines}
		{handles}
		selectedSlot={studio.selectedSlot}
		yDomain={mainDomain.current}
		showBandNames
		{height}
		actions={saveButtons}
		bind:svgElement={mainSvg}
		onLegendToggle={toggleSeries}
		onHandleDrag={dragHandle}
		onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
		onSelect={(slot) => (studio.selectedSlot = slot)}
		pickedId={library.selectedId}
		onPick={(id) => (library.selectedId = library.find(id) ? id : null)}
	/>
{/snippet}

<section class="graphs" aria-label="Graphs">
	{#if viewport.isPhone}
		{@render mainGraph(PHONE_HEIGHT)}
	{:else}
		<div class="first-screen" class:shared={belowMain !== undefined}>
			<div class="main-slot">{@render mainGraph()}</div>
			{#if belowMain}<div class="below-main">{@render belowMain()}</div>{/if}
		</div>
	{/if}
</section>

<style>
	.graphs {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}
	/* The main graph fills the window under the top bar, sharing it with the filters when the EQ
	   is on. */
	.first-screen {
		height: calc(100dvh - var(--top-bar-height, 80px) - var(--page-padding, 14px) * 2);
		min-height: var(--main-graph-min-height);
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.first-screen.shared {
		min-height: calc(var(--shared-graph-min-height) * 2);
	}
	.main-slot {
		flex: 1 1 0;
		min-height: 0;
	}
	.shared .main-slot {
		min-height: var(--shared-graph-min-height);
	}
	/* At most this share of the screen. More filters than fit scroll inside the panel. */
	.below-main {
		flex: 0 1 auto;
		max-height: 42%;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.below-main > :global(*) {
		flex: 1 1 auto;
	}
	.graphs :global(.actions button) {
		font-size: 12px;
		padding: 2px 8px;
	}
</style>
