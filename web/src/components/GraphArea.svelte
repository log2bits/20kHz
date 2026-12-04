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

	type View = 'response' | 'band' | 'filters' | 'difference' | 'knockout' | 'channels';
	const VIEW_LABELS: Record<View, string> = {
		response: 'Response',
		band: 'Position in band',
		filters: 'Filters',
		difference: 'Difference',
		knockout: 'Knockout',
		channels: 'L and R',
	};
	/** On a phone the main graph is one of the views. Elsewhere it's always shown. */
	const LOWER_VIEWS: View[] = ['filters', 'band', 'difference', 'knockout', 'channels'];
	const PHONE_VIEWS: View[] = ['response', ...LOWER_VIEWS];
	const RIG_NAMES: Record<Rig, string> = {
		bk5128: 'B&K 5128',
		iec711: 'IEC 711',
		gras43ag: 'GRAS 43AG',
		gras45ca: 'GRAS 45CA',
		gras45cc: 'GRAS 45CC',
		other: 'other rig',
	};
	const MAIN_HEIGHT = 320;
	const LOWER_HEIGHT = 230;
	const PHONE_HEIGHT = 230;
	/** z beyond this is drawn at the edge of the band view. */
	const Z_LIMIT = 3;
	/** Room above and below the largest gain a profile allows, in dB. */
	/** The filter graph shows at least +-this much, so a flat EQ doesn't look like a big one. */
	const MIN_FILTER_RANGE_DB = 6;
	const FILTER_PADDING_DB = 1.5;
	const FILTER_RANGE_EASE_MS = 300;

	let lowerView = $state<View>('filters');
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
	const center = $derived(report ? (curves?.center ?? report.center) : []);
	const band = $derived(
		report ? { upper: center.map((c, i) => c + report.half_width[i]), lower: center.map((c, i) => c - report.half_width[i]) } : null,
	);
	const measurement = $derived(studio.inputs.measurement);
	const measurementName = $derived(measurement?.meta.name ?? 'No measurement yet');
	const eqIsFlat = $derived((studio.shown?.filters ?? []).every(isIdle));

	const mainSeries = $derived.by((): Series[] => {
		if (!report) {
			if (!drawn?.before) return [];
			const series: Series[] = [{ id: 'before', label: 'Measurement', color: COLORS.before, values: drawn.before }];
			if (!eqIsFlat && drawn.after) series.push({ id: 'after', label: 'With EQ', color: COLORS.after, values: drawn.after, width: 2.1 });
			return series;
		}
		const series: Series[] = [{ id: 'center', label: `${goalName}${hasTweaks ? ' with tweaks' : ''}`, color: COLORS.center, values: center, dashed: true, width: 1.3 }];
		if (hasTweaks && studio.baseCenter) {
			series.push({ id: 'original', label: `Original ${goalName.toLowerCase()}`, color: COLORS.center, values: studio.baseCenter, dashed: true, width: 0.8 });
		}
		series.push({ id: 'before', label: 'Before', color: COLORS.before, values: report.before });
		if (curves) series.push({ id: 'after', label: 'After EQ', color: COLORS.after, values: curves.after, width: 2.1 });
		return series;
	});
	const mainDomain = $derived.by((): [number, number] => {
		if (report && band) {
			// The original target can sit far off the tweaked one after a big tweak, so it counts too.
			const original = hasTweaks ? (studio.baseCenter ?? []) : [];
			return niceDomain([report.before, band.upper, band.lower, curves?.after ?? [], original], 5, 2);
		}
		if (mainSeries.length > 0) return niceDomain([...mainSeries.map((series) => series.values), [-10, 10]], 5, 2);
		return [-10, 10];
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
	/** The range that fits every filter, the combined EQ and the handles, with room to spare. */
	const fittedFilterDomain = $derived.by((): [number, number] => {
		const values = [...(curves?.eq ?? []), ...(curves?.filters ?? []).flat(), ...handles.map((handle) => handle.gain)];
		const low = Math.min(-MIN_FILTER_RANGE_DB, ...values.map((value) => value - FILTER_PADDING_DB));
		const high = Math.max(MIN_FILTER_RANGE_DB, ...values.map((value) => value + FILTER_PADDING_DB));
		return [low, high];
	});
	/** Held while a handle is dragged, so the scale doesn't move under the pointer. */
	let heldFilterDomain = $state<[number, number] | null>(null);
	/** Eases to each new range rather than jumping, since solves and settles change it in steps. */
	const filterDomain = new Tween<[number, number]>([-MIN_FILTER_RANGE_DB, MIN_FILTER_RANGE_DB], { duration: FILTER_RANGE_EASE_MS, easing: cubicOut });
	$effect(() => {
		filterDomain.target = heldFilterDomain ?? fittedFilterDomain;
	});

	function dragHandle(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number) {
		if (phase === 'start') heldFilterDomain = filterDomain.current;
		if (phase === 'end') heldFilterDomain = null;
		studio.drag(slot, phase, frequency, gain);
	}

	function compare(before: ShapeStats, after: ShapeStats): string {
		return `outside ${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%, error SD ${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`;
	}
	const mainStats = $derived.by(() => {
		if (!report) return byHand ? 'No target yet, so nothing is solved.' : '';
		const parts = [compare(report.before_stats, report.after_stats)];
		if (studio.inputs.profile?.preamp) parts.push(`preamp ${report.preamp.toFixed(1)} dB`);
		return parts.join(', ');
	});
	const filterStats = $derived(
		report ? `max EQ ${report.max_eq_db >= 0 ? '+' : ''}${report.max_eq_db.toFixed(1)} dB, loudness change ${report.eq_erb_mean_db.toFixed(1)} dB` : '',
	);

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
		{band}
		yDomain={mainDomain}
		showBandNames
		{height}
		bind:svgElement={mainSvg}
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
	{:else if chosen === 'filters'}
		<Graph
			title="Filters"
			stats={byHand
				? 'No target yet, so the filters only move by hand. Drag a number to move one, scroll on it to change Q.'
				: `${filterStats}. Drag a number to tweak a filter on top of the fit, scroll on it to change Q.${idleCount > 0 ? ` ${idleCount} unused.` : ''}`}
			{frequencies}
			series={curves ? [{ id: 'eq', label: 'Combined EQ', color: COLORS.after, values: curves.eq, width: 2 }] : []}
			{thinLines}
			{handles}
			selectedSlot={studio.selectedSlot}
			yDomain={filterDomain.current}
			{height}
			onHandleDrag={dragHandle}
			onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
			onSelect={(slot) => (studio.selectedSlot = slot)}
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
