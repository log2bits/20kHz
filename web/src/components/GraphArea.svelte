<script lang="ts">
	import type { Snippet } from 'svelte';
	import Graph, { type Band, type Handle, type Series, type ThinLine } from './Graph.svelte';
	import KnockoutChart from './KnockoutChart.svelte';
	import Planned from './Planned.svelte';
	import { RIG_NAMES } from '../lib/catalog';
	import { savePng, saveSvg } from '../lib/imageExport';
	import { DISPLAY_GRID, levelOf, resample, shift } from '../lib/curveMath';
	import { COLORS, niceDomain } from '../lib/plot';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import type { Library, LibraryItem } from '../lib/library.svelte';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import { viewport } from '../lib/viewport.svelte';
	import type { CurveMeta, ShapeStats } from '../lib/types';

	/** `belowMain` goes under the main graph, sharing the first screen with it. */
	let { studio, library, belowMain }: { studio: Studio; library: Library; belowMain?: Snippet } = $props();

	type View = 'response' | 'band' | 'difference' | 'knockout' | 'channels';
	const VIEW_LABELS: Record<View, string> = {
		response: 'Response',
		band: 'Position in band',
		difference: 'Difference',
		knockout: 'Knockout',
		channels: 'L and R',
	};
	/** On a phone the main graph is one of the views. Elsewhere it's always shown. */
	const LOWER_VIEWS: View[] = ['band', 'difference', 'knockout', 'channels'];
	const PHONE_VIEWS: View[] = ['response', ...LOWER_VIEWS];
	const LOWER_HEIGHT = 230;
	const PHONE_HEIGHT = 230;
	/** z beyond this is drawn at the edge of the band view. */
	const Z_LIMIT = 3;
	/** The main graph shows at least +-this much, so a flat EQ doesn't look like a big one. */
	const MIN_RANGE_DB = 6;
	const RANGE_PADDING_DB = 1.5;
	const RANGE_EASE_MS = 300;
	const AFTER_ID = 'after';
	const EQ_ID = 'eq';

	let lowerView = $state<View>('band');
	let phoneView = $state<View>('response');
	let mainSvg = $state<SVGSVGElement | null>(null);
	/** The EQ's own lines on the main graph that are switched off. The EQ curve starts off. */
	let hiddenOverlays = $state<Set<string>>(new Set([EQ_ID]));

	const eqOn = $derived(library.eq.enabled);
	const report = $derived(eqOn ? studio.report : null);
	const curves = $derived(eqOn ? studio.curves : null);
	/** The solver's grid. The main graph redraws everything on DISPLAY_GRID. */
	const solverFrequencies = $derived(report?.frequencies ?? studio.preview?.frequencies ?? []);
	const onDisplayGrid = (values: number[]) => resample(solverFrequencies, values);
	/** Without a goal nothing is solved, and filters only move by hand. */
	const byHand = $derived(studio.request === null);
	const isBounds = $derived(report?.is_bounds ?? true);
	const center = $derived(report?.center ?? []);
	const measurementItem = $derived(eqOn ? library.measurement : undefined);
	const measurementName = $derived(measurementItem?.name ?? 'Curves');

	/** The goal's level from 200 Hz to 2 kHz, taken off the EQ's lines so they sit on the goal as drawn. */
	const goalLevel = $derived(report ? levelOf(report.center, report.frequencies) : 0);

	/** How far to move an item so it lines up. The EQ's measurement lines up with where the
	 *  solver put it against the goal, so the after-EQ line starts from it. */
	function offsetFor(item: LibraryItem, values: number[]): number {
		if (!item.leveled) return 0;
		if (report && item.id === library.eq.measurementId) return levelOf(report.before, report.frequencies) - goalLevel - levelOf(values);
		return -levelOf(values);
	}

	const drawnItems = $derived(
		library.items.map((item) => {
			const processed = library.process(item);
			const offset = offsetFor(item, processed.values);
			return {
				item,
				values: shift(processed.values, offset),
				upper: processed.upper && shift(processed.upper, offset),
				lower: processed.lower && shift(processed.lower, offset),
			};
		}),
	);

	const mainBands = $derived(
		drawnItems.flatMap(({ item, upper, lower }): Band[] =>
			upper && lower ? [{ id: item.id, upper, lower, color: item.color, hidden: !item.visible }] : [],
		),
	);

	const mainSeries = $derived.by((): Series[] => {
		const series: Series[] = drawnItems.map(({ item, values }) => {
			const dashed = item.kind === 'bounds' || item.role === 'target';
			return { id: item.id, label: item.name, color: item.color, values, dashed, width: dashed ? 1.4 : 1.8, hidden: !item.visible };
		});
		if (curves && measurementItem) {
			const after = onDisplayGrid(curves.after);
			series.push({ id: AFTER_ID, label: 'After EQ', color: COLORS.after, values: report ? shift(after, -goalLevel) : after, width: 2.1, hidden: hiddenOverlays.has(AFTER_ID) });
		}
		if (curves) series.push({ id: EQ_ID, label: 'EQ', color: COLORS.eq, values: onDisplayGrid(curves.eq), width: 1.6, hidden: hiddenOverlays.has(EQ_ID) });
		return series;
	});

	function toggleSeries(id: string) {
		const item = library.find(id);
		if (item) {
			library.change(id, { visible: !item.visible });
			return;
		}
		const next = new Set(hiddenOverlays);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		hiddenOverlays = next;
	}

	/** Before and after relative to the goal, through `transform`. */
	function relativeSeries(transform: (values: number[]) => number[]): Series[] {
		if (!report) return [];
		const series: Series[] = [{ id: 'before', label: 'Before', color: COLORS.before, values: transform(report.before), width: 1.5 }];
		if (curves) series.push({ id: 'after', label: 'After EQ', color: COLORS.after, values: transform(curves.after), width: 1.8 });
		return series;
	}
	const zSeries = $derived(relativeSeries((values) => values.map((v, i) => (v - center[i]) / (report?.half_width[i] ?? 1))));
	const differenceSeries = $derived(relativeSeries((values) => values.map((v, i) => v - center[i])));
	const tolerance = $derived(report ? { upper: report.half_width, lower: report.half_width.map((h) => -h) } : null);
	const toleranceBands = $derived<Band[]>(tolerance ? [{ id: 'tolerance', ...tolerance, color: 'var(--faint)', opacity: 0.35 }] : []);
	const differenceDomain = $derived(niceDomain([...differenceSeries.map((s) => s.values), tolerance?.upper ?? [], tolerance?.lower ?? []], 5, 1));

	const shownFilters = $derived(eqOn ? (studio.shown?.filters ?? []) : []);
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
	const idleCount = $derived(shownFilters.filter(isIdle).length);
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
		if (!eqOn) return 'Click a name below the graph to hide or show it. Turn on the EQ panel to fit filters.';
		if (!report) return byHand ? 'No goal yet, so filters only move by hand. Drag a number to move one, scroll on it to change Q.' : '';
		const parts = [compare(report.before_stats, report.after_stats)];
		parts.push(`max EQ ${report.max_eq_db >= 0 ? '+' : ''}${report.max_eq_db.toFixed(1)} dB`);
		if (studio.inputs.profile?.preamp) parts.push(`preamp ${report.preamp.toFixed(1)} dB`);
		if (idleCount > 0) parts.push(`${idleCount} unused`);
		return `${parts.join(', ')}. Drag a number to pin a filter there, scroll on it to change Q.`;
	});

	function creditFor(meta: CurveMeta): string {
		const parts = [meta.source && `from ${meta.source}`, meta.measurer && `measured by ${meta.measurer}`, meta.rig !== 'other' && `on a ${RIG_NAMES[meta.rig]}`];
		const known = parts.filter(Boolean);
		return known.length > 0 ? `${meta.name}, ${known.join(', ')}` : `${meta.name}. Source and rig not set.`;
	}
	const credit = $derived(measurementItem ? creditFor(measurementItem.source.curve.meta) : '');
	const title = $derived(eqOn && measurementItem ? `${measurementItem.name}, ${studio.inputs.profile?.name ?? ''}` : 'Frequency response');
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
	/>
{/snippet}

{#snippet view(chosen: View, height: number)}
	{#if chosen === 'response'}
		{@render mainGraph(height)}
	{:else if !report && (chosen === 'band' || chosen === 'difference' || chosen === 'knockout')}
		<div class="needs-goal" style:min-height="{height}px">
			<h3>{VIEW_LABELS[chosen]}</h3>
			<p class="muted">This compares the EQ with its goal, so it shows up once the EQ panel has one.</p>
		</div>
	{:else if chosen === 'band'}
		<Graph
			title={isBounds ? 'Position in band' : 'Error in tolerance units'}
			stats="z = 0 is the {isBounds ? 'center' : 'target'}, z = 1 the edge"
			frequencies={solverFrequencies}
			series={zSeries}
			guides={[-1, 0, 1]}
			yDomain={[-Z_LIMIT, Z_LIMIT]}
			yUnit="z"
			{height}
		/>
	{:else if chosen === 'difference'}
		<Graph
			title="Difference from the {isBounds ? 'bounds center' : 'target'}"
			stats="The gray band is {isBounds ? 'the bounds' : 'the tolerance'}."
			frequencies={solverFrequencies}
			series={differenceSeries}
			bands={toleranceBands}
			guides={[0]}
			yDomain={differenceDomain}
			{height}
		/>
	{:else if chosen === 'knockout'}
		<KnockoutChart filters={report?.filters ?? []} {height} />
	{:else}
		<div class="placeholder" style:min-height="{height}px">
			<Planned
				title="Left and right"
				detail="Both channels and the imbalance between them, with an EQ per ear. For now two files are averaged."
				when="Planned"
			/>
		</div>
	{/if}
{/snippet}

{#snippet chips(views: View[], chosen: View, choose: (next: View) => void)}
	<div class="chips" role="tablist" aria-label="Graph view">
		{#each views as option (option)}
			<button role="tab" aria-selected={chosen === option} class:active={chosen === option} onclick={() => choose(option)}>{VIEW_LABELS[option]}</button>
		{/each}
	</div>
{/snippet}

<section class="graphs" aria-label="Graphs">
	{#if viewport.isPhone}
		{#if eqOn}{@render chips(PHONE_VIEWS, phoneView, (next) => (phoneView = next))}{/if}
		{@render view(eqOn ? phoneView : 'response', PHONE_HEIGHT)}
	{:else}
		<div class="first-screen" class:shared={belowMain !== undefined}>
			<div class="main-slot">{@render mainGraph()}</div>
			{#if belowMain}<div class="below-main">{@render belowMain()}</div>{/if}
		</div>
		{#if eqOn}
			{@render chips(LOWER_VIEWS, lowerView, (next) => (lowerView = next))}
			{@render view(lowerView, LOWER_HEIGHT)}
		{/if}
	{/if}
</section>

<style>
	.graphs {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}
	.chips {
		display: flex;
		gap: 4px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chips button {
		font-size: 12px;
		padding: 3px 10px;
		white-space: nowrap;
		background: transparent;
		color: var(--text-secondary);
	}
	.chips button.active {
		background: var(--selected);
		border-color: var(--after);
		color: var(--text);
	}
	/* The main graph fills the window under the top bar, sharing it with the filters when the EQ
	   is on. The lower views scroll in below. */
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
	.placeholder {
		display: flex;
		align-items: flex-start;
	}
	.placeholder :global(.planned) {
		flex: 1;
	}
	.needs-goal h3 {
		font-size: 15px;
	}
	.needs-goal p {
		font-size: 12px;
		margin: 4px 0 0;
	}
</style>
