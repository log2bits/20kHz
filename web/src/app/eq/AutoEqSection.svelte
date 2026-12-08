<script lang="ts">
	// The Auto EQ switch. Off, the filters only move by hand. On, every filter that isn't pinned
	// is fit to the target, and a filter dragged by hand is pinned and added to the target, so
	// the rest refit around the change instead of undoing it.
	import Section from '../ui/Section.svelte';
	import Switch from '../ui/Switch.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';
	import type { Library } from '../../lib/library.svelte';

	let { studio, library, hasMeasurement, hasTarget }: { studio: Studio; library: Library; hasMeasurement: boolean; hasTarget: boolean } = $props();

	const solving = $derived(studio.status === 'solving');
	const stage = $derived(solving && studio.shown ? STAGE_LABELS[studio.shown.stage] : null);
	const fit = $derived(studio.report ? `${studio.report.before_stats.error_sd_db.toFixed(1)} to ${studio.report.after_stats.error_sd_db.toFixed(1)} dB` : null);
	const pins = $derived(studio.locks.length);
</script>

<Section label="Auto EQ">
	<Switch label="Auto EQ" checked={studio.autoEq} onchange={(on) => studio.setAutoEq(on)}>
		<span class="title">Auto EQ</span>
	</Switch>
	{#if !studio.autoEq}
		<p class="note">Off. Drag the filters on the graph to EQ by hand. Turn it on to fit them to the target.</p>
	{:else if !hasMeasurement}
		<p class="note">Pick a headphone and what it should sound like, and the filters fit to it.</p>
	{:else if !hasTarget}
		<p class="note">Pick what it should sound like, and the filters fit to it.</p>
	{:else}
		<p class="note">Drag a filter and it's pinned and added to the target. The rest refit around it.</p>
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
