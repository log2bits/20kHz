<script lang="ts">
	import Graph, { type Handle, type Series, type ThinLine } from './Graph.svelte';
	import KnockoutChart from './KnockoutChart.svelte';
	import Planned from './Planned.svelte';
	import { savePng, saveSvg } from '../lib/imageExport';
	import { COLORS, niceDomain } from '../lib/plot';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { isIdle, type Studio } from '../lib/studio.svelte';
	import { viewport } from '../lib/viewport.svelte';
	import type { CurveMeta, Rig, ShapeStats } from '../lib/types';

	let { studio }: { studio: Studio } = $props();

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
	const RIG_NAMES: Record<Rig, string> = {
		bk5128: 'B&K 5128',
		iec711: 'IEC 711',
		gras43ag: 'GRAS 43AG',
		gras45ca: 'GRAS 45CA',
		gras45cc: 'GRAS 45CC',
		other: 'other rig',
	};
	const MAIN_HEIGHT = 420;
	const LOWER_HEIGHT = 230;
	const PHONE_HEIGHT = 230;
	/** z beyond this is drawn at the edge of the band view. */
	const Z_LIMIT = 3;
	/** The main graph shows at least +-this much, so a flat EQ doesn't look like a big one. */
	const MIN_RANGE_DB = 6;
	const RANGE_PADDING_DB = 1.5;
	const RANGE_EASE_MS = 300;
	/** The response curves are shifted so the goal averages 0 dB here, where the EQ lives. The
	 *  preview without a goal is leveled over the same span in eq-core. */
	const LEVEL_FROM_HZ = 200;
	const LEVEL_TO_HZ = 2000;

	let lowerView = $state<View>('band');
	let phoneView = $state<View>('response');
	let mainSvg = $state<SVGSVGElement | null>(null);

	const report = $derived(studio.report);
	const curves = $derived(studio.curves);
	const drawn = $derived(studio.preview);
	const frequencies = $derived(report?.frequencies ?? drawn?.frequencies ?? []);
	/** Without a goal nothing is solved, and filters only move by hand. */
	const byHand = $derived(studio.request === null);
	const isBounds = $derived(report?.is_bounds ?? true);
	const hasTweaks = $derived(studio.locks.some((lock) => lock.kind === 'tweak'));
	const goalName = $derived(isBounds ? 'Bounds center' : 'Target');
	// Tweaks move the goal, and the curves follow them every drag frame. The report only
	// updates when a drag settles.
	// Until the first solve step, the curves can still be the no-target preview, with no center.
	const center = $derived(report ? (curves && curves.center.length === report.center.length ? curves.center : report.center) : []);
	const band = $derived(
		report ? { upper: center.map((c, i) => c + report.half_width[i]), lower: center.map((c, i) => c - report.half_width[i]) } : null,
	);
	const measurement = $derived(studio.inputs.measurement);
	const measurementName = $derived(measurement?.meta.name ?? 'No measurement yet');
	const eqIsFlat = $derived((studio.shown?.filters ?? []).every(isIdle));

	/** How far the goal's level sits from 0 dB, taken off every response curve on the main graph. */
	const levelShift = $derived.by(() => {
		if (!report) return 0;
		const inSpan = frequencies.flatMap((frequency, index) => (frequency >= LEVEL_FROM_HZ && frequency <= LEVEL_TO_HZ ? [center[index]] : []));
		return inSpan.length > 0 ? inSpan.reduce((sum, value) => sum + value, 0) / inSpan.length : 0;
	});
	const leveled = (values: number[]) => values.map((value) => value - levelShift);
	const mainBand = $derived(band && { upper: leveled(band.upper), lower: leveled(band.lower) });

	const mainSeries = $derived.by((): Series[] => {
		const series: Series[] = [];
		if (!report) {
			if (drawn?.before) series.push({ id: 'measurement', label: 'Measurement', color: COLORS.before, values: drawn.before });
			if (drawn?.before && !eqIsFlat && drawn.after) series.push({ id: 'after', label: 'With EQ', color: COLORS.after, values: drawn.after, width: 2.1 });
		} else {
			series.push({ id: 'center', label: `${goalName}${hasTweaks ? ' with tweaks' : ''}`, color: COLORS.center, values: leveled(center), dashed: true, width: 1.3 });
			if (hasTweaks && studio.baseCenter) {
				series.push({ id: 'original', label: `Original ${goalName.toLowerCase()}`, color: COLORS.center, values: leveled(studio.baseCenter), dashed: true, width: 0.8 });
			}
			series.push({ id: 'before', label: 'Before', color: COLORS.before, values: leveled(report.before) });
			if (curves) series.push({ id: 'after', label: 'After EQ', color: COLORS.after, values: leveled(curves.after), width: 2.1 });
		}
		if (curves) series.push({ id: 'eq', label: 'EQ', color: COLORS.eq, values: curves.eq, width: 1.6 });
		return series;
	});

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
	const differenceDomain = $derived(niceDomain([...differenceSeries.map((s) => s.values), tolerance?.upper ?? [], tolerance?.lower ?? []], 5, 1));

	const shownFilters = $derived(studio.shown?.filters ?? []);
	const thinLines = $derived(
		(curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values, highlighted: studio.selectedSlot === slot })),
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
		for (const values of [...mainSeries.map((series) => series.values), ...(curves?.filters ?? [])]) values.forEach(include);
		if (mainBand) [...mainBand.upper, ...mainBand.lower].forEach(include);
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
		if (!report) return byHand ? 'No target yet, so filters only move by hand. Drag a number to move one, scroll on it to change Q.' : '';
		const parts = [compare(report.before_stats, report.after_stats)];
		parts.push(`max EQ ${report.max_eq_db >= 0 ? '+' : ''}${report.max_eq_db.toFixed(1)} dB`);
		if (studio.inputs.profile?.preamp) parts.push(`preamp ${report.preamp.toFixed(1)} dB`);
		if (idleCount > 0) parts.push(`${idleCount} unused`);
		return `${parts.join(', ')}. Drag a number to tweak a filter, scroll on it to change Q.`;
	});

	function creditFor(meta: CurveMeta): string {
		const parts = [meta.source && `from ${meta.source}`, meta.measurer && `measured by ${meta.measurer}`, meta.rig !== 'other' && `on a ${RIG_NAMES[meta.rig]}`];
		const known = parts.filter(Boolean);
		return known.length > 0 ? `${meta.name}, ${known.join(', ')}` : `${meta.name}. Source and rig not set.`;
	}
	const credit = $derived(measurement ? creditFor(measurement.meta) : '');
</script>

{#snippet mainGraph(height: number)}
	<Graph
		title="{measurementName}, {studio.inputs.profile?.name ?? ''}"
		stats={mainStats}
		{credit}
		{frequencies}
		series={mainSeries}
		band={mainBand}
		{thinLines}
		{handles}
		selectedSlot={studio.selectedSlot}
		yDomain={mainDomain.current}
		showBandNames
		{height}
		bind:svgElement={mainSvg}
		startHidden={['before', 'eq']}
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
			<p class="muted">This compares the EQ with a target, so it shows up once one is loaded under Target.</p>
		</div>
	{:else if chosen === 'band'}
		<Graph
			title={isBounds ? 'Position in band' : 'Error in tolerance units'}
			stats="z = 0 is the {isBounds ? 'center' : 'target'}, z = 1 the edge"
			{frequencies}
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
			{frequencies}
			series={differenceSeries}
			band={tolerance}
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
	{#if frequencies.length === 0}
		<p class="muted loading" style:min-height="{MAIN_HEIGHT}px">Loading the solver...</p>
	{:else if viewport.isPhone}
		{@render chips(PHONE_VIEWS, phoneView, (next) => (phoneView = next))}
		{@render view(phoneView, PHONE_HEIGHT)}
	{:else}
		{@render mainGraph(MAIN_HEIGHT)}
		<div class="save">
			<button onclick={() => mainSvg && saveSvg(mainSvg, measurementName)}>Save SVG</button>
			<button onclick={() => mainSvg && savePng(mainSvg, measurementName)}>Save PNG</button>
		</div>
		{@render chips(LOWER_VIEWS, lowerView, (next) => (lowerView = next))}
		{@render view(lowerView, LOWER_HEIGHT)}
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
	.save {
		display: flex;
		gap: 4px;
		justify-content: flex-end;
		margin-top: -8px;
	}
	.save button {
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
	.loading {
		margin: 0;
	}
</style>
