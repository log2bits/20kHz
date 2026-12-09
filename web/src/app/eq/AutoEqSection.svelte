<script lang="ts">
	// The Auto EQ switch. Off, the filters only move by hand. On, every filter that isn't pinned
	// is fit to the target, and a filter dragged by hand is pinned and added to the target, so
	// the rest refit around the change instead of undoing it.
	import Section from '../ui/Section.svelte';
	import Switch from '../ui/Switch.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Scores } from '../../lib/scores.svelte';
	import { eqPercentiles } from './eqPercentiles';
	import { percentileColor } from '../ui/percentileColor';

	let { studio, library, scores, hasMeasurement, hasTarget }: { studio: Studio; library: Library; scores: Scores; hasMeasurement: boolean; hasTarget: boolean } = $props();

	const solving = $derived(studio.status === 'solving');
	const stage = $derived(solving && studio.shown ? STAGE_LABELS[studio.shown.stage] : null);
	const fit = $derived(studio.report ? `${studio.report.before_stats.error_sd_db.toFixed(1)} to ${studio.report.after_stats.error_sd_db.toFixed(1)} dB` : null);
	const pins = $derived(studio.locks.length);
	const percentiles = $derived(eqPercentiles(library, studio, scores));
	const PERCENTILE_TITLE = 'Its sound percentile before the EQ and with it: how many products of its kind it sounds better than, as the library ranks them';
</script>

<Section label="Auto EQ">
	<Switch label="Auto EQ" checked={studio.autoEq} onchange={(on) => studio.setAutoEq(on)}>
		<span class="title">Auto EQ</span>
	</Switch>
	{#if !studio.autoEq}
		<p class="note">Auto EQ is off. Drag filters on the graph to EQ by hand. Each one you move is pinned, so Auto EQ keeps it when it comes back on.</p>
	{:else if !hasMeasurement}
		<p class="note">Choose a headphone and a target, and Auto EQ fits the filters.</p>
	{:else if !hasTarget}
		<p class="note">Choose a target, and Auto EQ fits the filters.</p>
	{:else}
		<p class="note">Dragging a filter pins it, and the others refit around it.</p>
		{#if studio.status === 'error'}
			<p class="note problem">{studio.message}</p>
		{/if}
		<div class="fit">
			<span class="label" title="How far the curve sits from the target, before the EQ and after, as a standard deviation">Error</span>
			<span class="numbers">{stage ?? fit ?? ''}</span>
			<button class="text-button" disabled={!studio.request || solving} title="Search again from scratch with a new seed, with pins held. Each press can give a different EQ." onclick={() => studio.solveFromScratch()}>Re-solve</button>
			<button class="text-button" disabled={pins === 0} title="Let Auto EQ move every filter again" onclick={() => studio.unlockAll()}>Unpin {pins === 0 ? 'all' : pins}</button>
		</div>
	{/if}
	{#if percentiles}
		<div class="fit">
			<span class="label" title={PERCENTILE_TITLE}>Percentile</span>
			<span class="numbers"><span style:color={percentileColor(percentiles.before)}>{percentiles.before}</span> to <span style:color={percentileColor(percentiles.after)}>{percentiles.after}</span></span>
		</div>
	{/if}
	{#if studio.autoEq}
		<ApproximateSwitch {library} />
	{/if}
</Section>

<style>
	.title {
		color: var(--text-main);
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.note {
		margin: var(--space-2) 0 0;
	}
	.fit {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-4);
	}
	.label {
		color: var(--text-quiet);
	}
	.fit .numbers {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
