<script lang="ts">
	// Live: the RTA, which draws what the mic hears on the graph, averaged over time, and a sound
	// level meter. With pink noise playing, the RTA is a quick measurement that updates as the EQ
	// or the mic moves.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import Select from '../ui/Select.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Switch from '../ui/Switch.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import type { MeterSpeed, Measurer, RtaAveraging } from '../../lib/measure/measurer.svelte';
	import type { Weighting } from '../../lib/measure/levels';

	let { measurer }: { measurer: Measurer } = $props();

	const AVERAGING: { value: RtaAveraging; label: string; hint: string }[] = [
		{ value: 'fast', label: 'Fast', hint: 'Follows the sound within a quarter second' },
		{ value: 'slow', label: 'Slow', hint: 'Averages about two seconds' },
		{ value: 'steady', label: 'Steady', hint: 'Keeps averaging until reset, which settles noise into a smooth line' },
	];
	const RESOLUTIONS = [3, 6, 12, 24, 48].map((fraction) => ({ value: String(fraction), label: `1/${fraction} octave` }));
	const WEIGHTINGS: { value: Weighting; label: string; hint: string }[] = [
		{ value: 'A', label: 'A', hint: 'Weighted like hearing at a quiet level, which counts little bass. What noise limits use' },
		{ value: 'C', label: 'C', hint: 'Nearly flat, with only the deepest bass left out. What setting speaker levels uses' },
		{ value: 'Z', label: 'Z', hint: 'Flat, everything counted' },
	];
	const SPEEDS: { value: MeterSpeed; label: string }[] = [
		{ value: 'fast', label: 'Fast' },
		{ value: 'slow', label: 'Slow' },
	];

	let calibrating = $state(false);
	const unit = $derived(measurer.offsetDb === null ? 'dBFS' : `dB${measurer.weighting}`);
</script>

<Section title="Live">
	<Switch checked={measurer.rtaOn} label="RTA" onchange={(on) => measurer.setRta(on)}>RTA, what the mic hears</Switch>
	{#if measurer.rtaOn}
		<Field label="Averaging">
			<Segmented label="RTA averaging" value={measurer.rtaAveraging} choices={AVERAGING} onchange={(averaging: RtaAveraging) => measurer.setRtaAveraging(averaging)} />
		</Field>
		<Field label="Detail">
			<Select ariaLabel="RTA resolution" value={String(measurer.rtaFraction)} choices={RESOLUTIONS} onchange={(fraction) => (measurer.rtaFraction = Number(fraction))} />
		</Field>
		{#if measurer.rtaAveraging === 'steady'}<div class="inline"><button class="control quiet" onclick={() => measurer.resetRta()}>Start the average again</button></div>{/if}
	{/if}
	<Field label="Sound level">
		<span class="level">
			<span class="numbers reading">{measurer.meterDb === null ? '-' : measurer.meterDb.toFixed(1)}</span>
			<span class="unit">{unit}</span>
		</span>
	</Field>
	<Field label="Weighting">
		<Segmented label="Weighting" value={measurer.weighting} choices={WEIGHTINGS} onchange={(weighting: Weighting) => (measurer.weighting = weighting)} />
	</Field>
	<Field label="Speed">
		<Segmented label="Meter speed" value={measurer.meterSpeed} choices={SPEEDS} onchange={(speed: MeterSpeed) => (measurer.meterSpeed = speed)} />
	</Field>
	{#if calibrating}
		<Field label="It reads" title="Hold a sound level meter you trust next to the mic, play pink noise, and type what it reads">
			<NumberInput
				value={null}
				label="What your meter reads"
				unit="dB"
				placeholder="Like 75"
				onchange={(text) => {
					const reading = Number(text);
					if (text.trim() && Number.isFinite(reading)) measurer.calibrateTo(reading);
					calibrating = false;
				}}
			/>
		</Field>
	{:else}
		<div class="inline"><button class="control quiet" title="Match the meter to one you trust, or to a calibrator" onclick={() => (calibrating = true)}>{measurer.offsetDb === null ? 'Set it to read dB SPL' : 'Match it to another meter'}</button></div>
	{/if}
	{#if measurer.offsetDb === null}<p class="note">Reads dBFS, the input's own scale, until a calibration file or another meter sets it to dB SPL.</p>{/if}
</Section>

<style>
	.level {
		display: flex;
		align-items: baseline;
		gap: var(--gap);
		padding-left: var(--inset);
	}
	.reading {
		font-size: var(--size-heading);
	}
	.unit {
		color: var(--text-quiet);
	}
</style>
