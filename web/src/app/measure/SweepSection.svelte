<script lang="ts">
	// Measure: plays a sweep from the speakers picked and records it. The hint names the next
	// measurement, so taking a few seats in a row needs no thought.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import Select from '../ui/Select.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import type { Measurer } from '../../lib/measure/measurer.svelte';
	import type { Speakers } from '../../lib/measure/measurement';
	import { SPEAKER_CHOICES } from './choices';

	let { measurer }: { measurer: Measurer } = $props();

	const LENGTHS = [3, 6, 12].map((seconds) => ({ value: String(seconds), label: `${seconds} seconds`, hint: seconds > 6 ? 'Longer sweeps rise further over the noise' : undefined }));
	const LEVELS = [-24, -18, -12, -6].map((db) => ({ value: String(db), label: `${db} dBFS` }));

	const busy = $derived(measurer.phase !== 'idle');
	const buttonText = $derived(measurer.phase === 'sweeping' ? 'Measuring' : measurer.phase === 'reading' ? 'Reading' : 'Measure');
</script>

<Section title="Measure">
	<p class="note">Plays a sweep and records it. Put the mic where your head goes, at ear height, pointing at the ceiling.</p>
	<Field label="Speakers">
		<Segmented label="Speakers to measure" value={measurer.sweepSpeakers} choices={SPEAKER_CHOICES} disabled={busy} onchange={(speakers: Speakers) => (measurer.sweepSpeakers = speakers)} />
	</Field>
	<Field label="Sweep">
		<Select ariaLabel="Sweep length" value={String(measurer.sweepSeconds)} choices={LENGTHS} onchange={(seconds) => (measurer.sweepSeconds = Number(seconds))} />
	</Field>
	<Field label="Level" title="How loud the sweep plays, before your volume knob. Turn the volume up until the mic's level reads well over the noise">
		<Select ariaLabel="Sweep level" value={String(measurer.sweepLevelDb)} choices={LEVELS} onchange={(db) => (measurer.sweepLevelDb = Number(db))} />
	</Field>
	<div class="go">
		<span class="note">{busy ? (measurer.phase === 'sweeping' ? 'Keep quiet for a few seconds' : 'Working it out') : `${measurer.nextName} next`}</span>
		<button class="main-button" disabled={busy} onclick={() => void measurer.measure()}>{buttonText}</button>
	</div>
</Section>

<style>
	.go {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-4);
	}
	.go .note {
		margin: 0;
	}
</style>
