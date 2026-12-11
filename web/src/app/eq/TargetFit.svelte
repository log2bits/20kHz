<script lang="ts">
	// How close Auto EQ gets a preset to its target: the error before and after, its percentile,
	// and Re-solve and Unpin. Dragging a filter pins it, and the others refit around it.
	import Field from '../ui/Field.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Scores } from '../../lib/scores.svelte';
	import { eqPercentiles } from './eqPercentiles';
	import { percentileColor } from '../ui/percentileColor';

	let { studio, library, scores }: { studio: Studio; library: Library; scores: Scores } = $props();

	const PERCENTILE_TITLE = 'Its sound percentile before the EQ and with it: how many products of its kind it sounds better than, as the library ranks them';
	const solving = $derived(studio.status === 'solving');
	const stage = $derived(solving && studio.shown ? STAGE_LABELS[studio.shown.stage] : null);
	const fit = $derived(studio.report ? `${studio.report.before_stats.error_sd_db.toFixed(1)} to ${studio.report.after_stats.error_sd_db.toFixed(1)} dB` : null);
	const pins = $derived(studio.locks.length);
	const percentiles = $derived(eqPercentiles(library, studio, scores));
</script>

{#if studio.status === 'error'}
	<p class="note problem">{studio.message}</p>
{/if}
<Field label="Fit" title="How far the curve sits from the target, before the EQ and after, as a standard deviation">
	<span class="numbers value">{stage ?? fit ?? ''}</span>
</Field>
<div class="buttons">
	<button class="text-button" disabled={!studio.request || solving} title="Search again from scratch with a new seed, with pins held. Each press can give a different EQ." onclick={() => studio.solveFromScratch()}>Re-solve</button>
	<button class="text-button" disabled={pins === 0} title="Let Auto EQ move every filter again" onclick={() => studio.unlockAll()}>Unpin {pins === 0 ? 'all' : pins}</button>
</div>
{#if percentiles}
	<Field label="Percentile" title={PERCENTILE_TITLE}>
		<span class="numbers value"><span style:color={percentileColor(percentiles.before)}>{percentiles.before}</span> to <span style:color={percentileColor(percentiles.after)}>{percentiles.after}</span></span>
	</Field>
{/if}
<ApproximateSwitch {library} />

<style>
	.value {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Lined up under the values, past the labels. */
	.buttons {
		display: flex;
		gap: 12px;
		margin: -4px 0 4px calc(var(--field-label-width, 84px) + 10px);
	}
	.buttons .text-button {
		padding: 0;
	}
	.problem {
		margin: 4px 0;
	}
</style>
