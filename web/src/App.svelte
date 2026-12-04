<script lang="ts">
	import Graph, { type Handle, type Series, type ThinLine } from './components/Graph.svelte';
	import InputPanel from './components/InputPanel.svelte';
	import FilterTable from './components/FilterTable.svelte';
	import ExportPanel from './components/ExportPanel.svelte';
	import ComparePanel from './components/ComparePanel.svelte';
	import { builtinCompensations, builtinProfiles, loadCore } from './lib/core';
	import { savePng, saveSvg } from './lib/imageExport';
	import { COLORS, comparisonColor, niceDomain } from './lib/plot';
	import { isIdle, STAGE_LABELS, Studio } from './lib/studio.svelte';
	import type { DeviceProfile, NamedCurve, Report, ShapeStats, ValueRange } from './lib/types';

	/** z beyond this is drawn at the edge of the z panel. */
	const Z_LIMIT = 3;
	/** Room above and below the largest gain a profile allows, in dB. */
	const GAIN_HEADROOM_DB = 2;

	const studio = new Studio();
	let profiles = $state<DeviceProfile[]>([]);
	let compensations = $state<NamedCurve[]>([]);
	let loadFailed = $state('');
	let mainSvg = $state<SVGSVGElement | null>(null);

	loadCore()
		.then(() => {
			profiles = builtinProfiles();
			compensations = builtinCompensations();
		})
		.catch((error) => (loadFailed = String(error)));

	const report = $derived(studio.report);
	const curves = $derived(studio.curves);
	const frequencies = $derived(report?.frequencies ?? []);
	const isBounds = $derived(report?.is_bounds ?? true);
	const hasTweaks = $derived(studio.locks.some((lock) => lock.kind === 'tweak'));
	const bandLabel = $derived(`${isBounds ? 'Bounds center' : 'Target'}${hasTweaks ? ' with tweaks' : ''}`);
	// Tweaks move the goal, and the curves follow them every drag frame. The report only
	// updates when a drag settles.
	const center = $derived(curves?.center ?? report?.center ?? []);
	const band = $derived(
		report ? { upper: center.map((c, i) => c + report.half_width[i]), lower: center.map((c, i) => c - report.half_width[i]) } : null,
	);
	const mainSeries = $derived.by((): Series[] => {
		if (!report) return [];
		const series: Series[] = [{ id: 'center', label: bandLabel, color: COLORS.center, values: center, dashed: true, width: 1.3 }];
		if (hasTweaks && studio.baseCenter) {
			series.push({ id: 'original', label: isBounds ? 'Original center' : 'Original target', color: COLORS.center, values: studio.baseCenter, dashed: true, width: 0.8 });
		}
		series.push({ id: 'before', label: 'Before', color: COLORS.before, values: report.before });
		if (curves) series.push({ id: 'after', label: 'After EQ', color: COLORS.after, values: curves.after, width: 2.1 });
		return [...series, ...comparisonSeries((comparison) => comparison.after)];
	});
	const mainDomain = $derived(report && band ? niceDomain([report.before, band.upper, band.lower], 5, 2) : ([-10, 10] as [number, number]));

	const zSeries = $derived.by((): Series[] => {
		if (!report) return [];
		const z = (values: number[]) => values.map((v, i) => (v - center[i]) / report.half_width[i]);
		const series: Series[] = [{ id: 'before', label: 'Before', color: COLORS.before, values: z(report.before), width: 1.5 }];
		if (curves) series.push({ id: 'after', label: 'After EQ', color: COLORS.after, values: z(curves.after), width: 1.8 });
		// Against each preset's own report, which is scored on the goal without tweaks.
		const presetZ = (preset: Report) => preset.after.map((v, i) => (v - preset.center[i]) / preset.half_width[i]);
		return [...series, ...comparisonSeries(presetZ)];
	});

	/** One series per scored preset, in its comparison color. */
	function comparisonSeries(values: (report: Report) => number[]): Series[] {
		return studio.comparisons.flatMap((comparison, index): Series[] =>
			comparison.report
				? [{ id: `preset-${comparison.id}`, label: comparison.name, color: comparisonColor(index), values: values(comparison.report), width: 1.4 }]
				: [],
		);
	}

	const shownFilters = $derived(studio.shown?.filters ?? []);
	const thinLines = $derived(
		(curves?.filters ?? []).map((values, slot): ThinLine => ({ label: String(slot + 1), values, highlighted: studio.selectedSlot === slot })),
	);
	// Unused filters would all sit on top of each other at 0 dB. They're in the table instead,
	// where typing a gain brings one into play. The dragged one stays even if it reaches 0 dB.
	const handles = $derived(
		shownFilters
			.map((filter, slot): Handle => ({ slot, label: String(slot + 1), frequency: filter.frequency, gain: filter.gain, locked: studio.isLocked(slot) }))
			.filter((handle) => !isIdle(shownFilters[handle.slot]) || handle.slot === studio.selectedSlot),
	);
	const idleCount = $derived(shownFilters.filter(isIdle).length);
	const filterDomain = $derived.by((): [number, number] => {
		const profile = studio.inputs.profile;
		if (!profile) return [-12, 12];
		const slots = Array.isArray(profile.slots) ? profile.slots : [profile.slots];
		const rangeMax = (range: ValueRange) => {
			const values = Array.isArray(range) ? range.slice(0, 2) : range.values;
			return Math.max(...values.map(Math.abs));
		};
		const limit = Math.max(...slots.map((slot) => rangeMax(slot.gain))) + GAIN_HEADROOM_DB;
		return [-limit, limit];
	});

	function compare(before: ShapeStats, after: ShapeStats): string {
		return `outside ${before.outside_percent.toFixed(0)}% to ${after.outside_percent.toFixed(1)}%, error SD ${before.error_sd_db.toFixed(2)} to ${after.error_sd_db.toFixed(2)} dB`;
	}

	const mainStats = $derived.by(() => {
		if (!report) return '';
		const parts = [compare(report.before_stats, report.after_stats)];
		if (studio.inputs.profile?.preamp) parts.push(`preamp ${report.preamp.toFixed(1)} dB`);
		return parts.join(', ');
	});
	const filterStats = $derived(
		report ? `max EQ ${report.max_eq_db >= 0 ? '+' : ''}${report.max_eq_db.toFixed(1)} dB, loudness change ${report.eq_erb_mean_db.toFixed(1)} dB` : '',
	);
	const measurementName = $derived(studio.inputs.measurement?.meta.name ?? 'Measurement');

	const statusLine = $derived.by(() => {
		const timing = studio.timing;
		switch (studio.status) {
			case 'waiting':
				return studio.message || 'Load a measurement to start.';
			case 'solving':
				return studio.shown ? `${STAGE_LABELS[studio.shown.stage]}...` : 'Solving...';
			case 'dragging':
				return 'Dragging. The goal moves with your filter, and the others keep fitting the original.';
			case 'error':
				return studio.message;
			default:
				if (!timing) return '';
				return `Solved in ${timing.totalMs.toFixed(0)} ms, first filters at ${timing.firstReportMs?.toFixed(0) ?? '-'} ms, ${timing.reports} steps shown.`;
		}
	});
</script>

<header>
	<h1>EQ Studio</h1>
	<p class="status" class:error={studio.status === 'error'} aria-live="polite" title={loadFailed || statusLine}>{loadFailed || statusLine}</p>
</header>

<main>
	<aside>
		{#if profiles.length > 0}
			<InputPanel {studio} {profiles} {compensations} />
		{/if}
	</aside>

	<section class="results">
		{#if report}
			<Graph
				title="{measurementName}, {studio.inputs.profile?.name ?? ''}"
				stats={mainStats}
				{frequencies}
				series={mainSeries}
				{band}
				yDomain={mainDomain}
				height={300}
				bind:svgElement={mainSvg}
			/>
			<div class="graph-actions">
				<div class="save">
					<button onclick={() => mainSvg && saveSvg(mainSvg, measurementName)}>SVG</button>
					<button onclick={() => mainSvg && savePng(mainSvg, measurementName)}>PNG</button>
				</div>
			</div>

			<Graph
				title={isBounds ? 'Position in band' : 'Error in tolerance units'}
				stats="z = 0 is the {isBounds ? 'center' : 'target'}, z = 1 the edge"
				{frequencies}
				series={zSeries}
				guides={[-1, 0, 1]}
				yDomain={[-Z_LIMIT, Z_LIMIT]}
				yUnit="z"
				height={150}
			/>

			{#if curves}
				<Graph
					title="Filters"
					stats="{filterStats}. Drag a number to tweak a filter on top of the fit, scroll on it to change Q.{idleCount > 0 ? ` ${idleCount} unused, set them in the table.` : ''}"
					{frequencies}
					series={[{ id: 'eq', label: 'Combined EQ', color: COLORS.after, values: curves.eq, width: 2 }]}
					{thinLines}
					{handles}
					selectedSlot={studio.selectedSlot}
					yDomain={filterDomain}
					height={240}
					onHandleDrag={(slot, phase, frequency, gain) => studio.drag(slot, phase, frequency, gain)}
					onHandleWheel={(slot, factor) => studio.wheelQ(slot, factor)}
					onSelect={(slot) => (studio.selectedSlot = slot)}
				/>
				<FilterTable {studio} />
			{/if}

			<h3 class="section">Compare with other presets</h3>
			<ComparePanel {studio} />

			{#if studio.solution && studio.inputs.profile}
				<h3 class="section">Export</h3>
				<ExportPanel solution={studio.solution} sampleRate={studio.inputs.profile.sample_rate} name={measurementName} />
			{/if}
		{:else}
			<div class="empty">
				<p>Load a measurement, pick a goal and a device, and the solver runs on its own.</p>
				<p class="muted">Everything runs in your browser. Nothing is uploaded.</p>
			</div>
		{/if}
	</section>
</main>

<style>
	/* One line whatever the status says. A status that wrapped would shift the graphs under a
	   dragged handle. */
	header {
		display: flex;
		align-items: baseline;
		gap: 4px 16px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--grid);
	}
	h1 {
		font-size: 18px;
		flex: none;
	}
	.status {
		margin: 0;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-secondary);
		font-size: 13px;
	}
	.status.error {
		color: var(--danger);
	}
	main {
		display: grid;
		grid-template-columns: minmax(260px, 320px) minmax(0, 1fr);
		gap: 24px;
		padding: 16px;
		max-width: 1400px;
	}
	aside {
		min-width: 0;
	}
	.results {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}
	.graph-actions {
		display: flex;
		gap: 12px;
		align-items: start;
		margin-top: -6px;
	}
	.save {
		display: flex;
		gap: 4px;
		margin-left: auto;
	}
	.save button {
		font-size: 12px;
		padding: 3px 8px;
	}
	.section {
		font-size: 15px;
		margin-top: 6px;
	}
	.empty {
		padding: 40px 0;
		color: var(--text-secondary);
	}
	@media (max-width: 800px) {
		main {
			grid-template-columns: minmax(0, 1fr);
			padding: 12px 16px;
		}
	}
</style>
