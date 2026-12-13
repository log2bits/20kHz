<script lang="ts">
	// How close Auto EQ gets a preset to its target: the error before and after, and Re-solve and
	// Unpin. Dragging a filter pins it, and the others refit around it.
	import Field from '../ui/Field.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';
	import type { Library } from '../../lib/library.svelte';

	let { studio, library }: { studio: Studio; library: Library } = $props();

	const solving = $derived(studio.status === 'solving');
	const stage = $derived(solving && studio.shown ? STAGE_LABELS[studio.shown.stage] : null);
	const fit = $derived(studio.report ? `${studio.report.before_stats.error_sd_db.toFixed(1)} to ${studio.report.after_stats.error_sd_db.toFixed(1)} dB` : null);
	const pins = $derived(studio.locks.length);
</script>

{#if studio.status === 'error'}
	<p class="note problem">{studio.message}</p>
{/if}
<Field label="Fit" title="How far the curve sits from the target, before the EQ and after, as a standard deviation">
	<span class="numbers value">{stage ?? fit ?? ''}</span>
</Field>
<Field label="">
	<span class="inline buttons">
		<button class="control quiet" disabled={!studio.request || solving} title="Search again from scratch with a new seed, with pins held. Each press can give a different EQ." onclick={() => studio.solveFromScratch()}>Re-solve</button>
		<button class="control quiet" disabled={pins === 0} title="Let Auto EQ move every filter again" onclick={() => studio.unlockAll()}>Unpin {pins === 0 ? 'all' : pins}</button>
	</span>
</Field>
<ApproximateSwitch {library} />

<style>
	.value {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The buttons' text lines up with the values over and under them. */
	.buttons {
		margin-left: calc(-1 * var(--inset));
	}
</style>
