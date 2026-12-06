<script lang="ts">
	import FilterEditor from './FilterEditor.svelte';
	import Panel from '../ui/Panel.svelte';
	import IconButton from '../ui/IconButton.svelte';
	import Toggle from '../ui/Toggle.svelte';
	import Graph, { type Band, type Handle, type Series, type ThinLine } from './Graph.svelte';
	import { RIG_NAMES } from '../lib/catalog';
	import { savePng, saveSvg } from '../lib/imageExport';
	import { applySmoothing, DISPLAY_GRID, fillGaps, levelOf, resample, shift, subtract } from '../lib/curveMath';
	import { COLORS } from '../lib/plot';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import type { Display, Library, LibraryItem } from '../lib/library.svelte';
		import type { Setup } from '../lib/setup.svelte';
		import { isIdle, type Studio } from '../lib/studio.svelte';
	import type { CurveMeta } from '../lib/types';

	/** The graph panel. Comparing, it draws the curves. In EQ mode it draws only the target,
	 *  the measurement with the EQ on and its error, plus the original if it's switched on, and
	 *  the filter handles, with the picked filter's knobs floating beside its handle. */
	let { studio, setup, library, eqMode }: { studio: Studio; setup: Setup; library: Library; eqMode: boolean } = $props();

	/** The graph always shows at least -20 to +20 dB, and only grows past it in whole 5 dB steps
	 *  when something on it goes further. */
	const BASE_DOMAIN_DB: [number, number] = [-20, 20];
	const DOMAIN_STEP_DB = 5;
	/** The plot area's width over its height, 20 Hz to 20 kHz against the dB range. It never
	 *  changes, so curves keep the same slopes at any window size. */
	const PLOT_ASPECT_RATIO = 1740 / 927;
	const RANGE_EASE_MS = 300;
	const AFTER_ID = 'after';
	const ESTIMATE_ID = 'estimate';
	const ESTIMATE_BAND_ID = 'estimate-band';
	/** The estimate sits back behind the curves the EQ is about. */
	const ESTIMATE_OPACITY = 0.7;
	const SAVE_MENU_WIDTH = 200;
	let showSave = $state(false);
	let saveButton = $state<HTMLButtonElement | null>(null);

	let mainPlot = $state<HTMLDivElement | null>(null);
	/** The measurement as it was, before the EQ. Off at first, since the EQ view is about where
	 *  the EQ lands against the target. */
	let showOriginal = $state(false);
	let showEstimate = $state(false);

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

	/** In EQ mode, only the target and, when it's on, the original measurement. */
	const shownInEq = (item: LibraryItem) => item.id === library.eq.targetId || (showOriginal && item.id === library.eq.measurementId);
	const drawnItems = $derived(
		placedItems
			.filter(({ item }) => !eqMode || shownInEq(item))
			.map(({ item, values, upper, lower }) => ({
				item,
				values: relative(values),
				upper: upper && relative(upper),
				lower: lower && relative(lower),
			})),
	);
	/** The measurement with the EQ on, leveled against the target like the target is drawn. */
	const afterValues = $derived.by(() => {
		if (!eqMode || !curves || !measurementItem) return null;
		const after = library.measuredAfter(measurementItem, solverFrequencies, curves.after);
		return relative(report ? shift(after, -targetLevel) : after);
	});

	/** How unsure the estimate is at each frequency, as an SD in dB, when it's estimated. */
	const estimateSd = $derived(eqMode && measurementItem ? library.estimateSdOf(measurementItem) : null);
	/** What the EQ fits instead of the measurement, drawn where the measurement is. */
	const estimateValues = $derived.by(() => {
		if (!estimateSd || !showEstimate || !measurementItem) return null;
		const gap = library.estimateGapOf(measurementItem);
		const placed = placedItems.find(({ item }) => item.id === measurementItem.id);
		return gap && placed ? relative(subtract(placed.values, applySmoothing(gap, measurementItem.smoothing))) : null;
	});

	/** Where the real headphone likely is: the estimate plus or minus one SD, about 68%. */
	const estimateBand = $derived<Band | null>(
		estimateValues && estimateSd && measurementItem
			? {
					id: ESTIMATE_BAND_ID,
					upper: estimateValues.map((value, point) => value + estimateSd[point]),
					lower: estimateValues.map((value, point) => value - estimateSd[point]),
					color: library.colorOf(measurementItem),
					opacity: ESTIMATE_OPACITY,
				}
			: null,
	);
	const mainBands = $derived([
		...drawnItems.flatMap(({ item, upper, lower }): Band[] =>
			upper && lower ? [{ id: item.id, upper, lower, color: library.colorOf(item), hidden: item.display === 'hidden', opacity: opacityOf(item.display) }] : [],
		),
		...(estimateBand ? [estimateBand] : []),
	]);

	const mainSeries = $derived.by((): Series[] => {
		const series: Series[] = drawnItems.map(({ item, values }) => {
			const dashed = item.id === library.eq.targetId;
			const series: Series = { id: item.id, label: item.name, color: library.colorOf(item), values, dashed, width: dashed ? 2.2 : 2.6 };
			return { ...series, hidden: item.display === 'hidden', opacity: opacityOf(item.display) };
		});
		if (estimateValues && measurementItem) series.push({ id: ESTIMATE_ID, label: 'Estimate', color: library.colorOf(measurementItem), values: estimateValues, spread: estimateSd ?? undefined, dashed: true, width: 1.6, opacity: ESTIMATE_OPACITY });
		if (afterValues) series.push({ id: AFTER_ID, label: 'After EQ', color: COLORS.after, values: afterValues, width: 3 });
		return series;
	});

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
	/** The base range, grown in whole steps to fit any curve, filter or handle past it. */
	const fittedMainDomain = $derived.by((): [number, number] => {
		let [low, high] = BASE_DOMAIN_DB;
		const include = (value: number) => {
			if (!Number.isFinite(value)) return;
			low = Math.min(low, Math.floor(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
			high = Math.max(high, Math.ceil(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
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
	const mainDomain = new Tween<[number, number]>(BASE_DOMAIN_DB, { duration: RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		mainDomain.target = heldMainDomain ?? fittedMainDomain;
	});

	function dragHandle(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number) {
		if (phase === 'start') heldMainDomain = mainDomain.current;
		if (phase === 'end') heldMainDomain = null;
		studio.drag(slot, phase, frequency, gain);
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
	/** Some curve on the graph has a conversion to the 5128, so the switch for them shows. */
	const convertible = $derived(library.items.some((item) => library.conversionOf(item) !== null));
	const subtitle = $derived.by(() => {
		if (eqMode && measurementItem) return creditFor(library.curveOf(measurementItem).meta);
		return flatItem ? `relative to c${flatItem.tag}` : '';
	});
</script>

{#snippet filterPopover(filterSlot: number)}
	<FilterEditor {studio} {setup} {filterSlot} />
{/snippet}

<Panel {title} name flush>
	{#snippet actions()}
		{#if eqMode || flatItem || convertible}
			<div class="view-toggles">
				{#if convertible}
					<Toggle
						pressed={library.convertToReference}
						title={library.convertToReference ? 'Curves from other rigs are converted to read like a B&K 5128. Click to draw them as measured.' : 'Click to convert curves from other rigs to read like a B&K 5128'}
						onchange={(on) => library.setConvertToReference(on)}>As 5128</Toggle
					>
				{/if}
				{#if eqMode}
					<Toggle pressed={showOriginal} title="The measurement as it was, before the EQ" onchange={(on) => (showOriginal = on)}>Original</Toggle>
					{#if estimateSd}
						<Toggle pressed={showEstimate} title="What the EQ fits instead of the measurement: its likeliest response, from the database, with a band where the real headphone likely is" onchange={(on) => (showEstimate = on)}>Estimate</Toggle>
					{/if}
				{/if}
				{#if flatItem}
					<Toggle pressed title="Back to drawing every curve as measured" onchange={() => library.toggleFlat(flatItem.id)}>Flat <span class="keep-case">c{flatItem.tag}</span></Toggle>
				{/if}
			</div>
			<span class="icon-divider" aria-hidden="true"></span>
		{/if}
		<IconButton bind:element={saveButton} icon="download" label="Save the graph as an image" pressed={showSave} onclick={() => (showSave = !showSave)} />
	{/snippet}
	{#if subtitle}<p class="credit" title={subtitle}>{subtitle}</p>{/if}
	<div class="plot-slot">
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
			aspectRatio={PLOT_ASPECT_RATIO}
			handlePopover={eqMode ? filterPopover : undefined}
			bind:plotElement={mainPlot}
			onHandleDrag={dragHandle}
			onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
			onSelect={(slot) => (studio.selectedSlot = slot)}
			onHandleDoubleClick={(slot) => studio.togglePin(slot)}
			pickedId={library.selectedId}
			onPick={(id) => (library.selectedId = library.find(id) ? id : null)}
		/>
	</div>
</Panel>

<Panel title="Save the graph" floating transient bind:open={showSave} anchor={saveButton} width={SAVE_MENU_WIDTH}>
	<div class="save">
		<button onclick={() => mainPlot && saveSvg(mainPlot, measurementName)}>SVG</button>
		<button onclick={() => mainPlot && savePng(mainPlot, measurementName)}>PNG</button>
	</div>
</Panel>

<style>
	/* Who measured the curve, above the plot. */
	.credit {
		flex: none;
		padding: var(--space-stack) calc(var(--pad) * 2) 0;
		color: var(--faint);
		font-size: var(--text-small);
		line-height: var(--text-small-line);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* Only as tall as the graph wants, but it gives way when the window is short. */
	.plot-slot {
		flex: 0 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	/* What the graph shows, beside its save button. */
	.view-toggles {
		display: flex;
		gap: 4px;
		margin-right: 4px;
	}
	.save {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-inline);
	}
</style>
