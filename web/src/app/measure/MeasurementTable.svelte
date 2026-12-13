<script lang="ts">
	// The measurements as a table under the graph: when each was taken, its level, distortion
	// and how far it sits over the noise. Averaging what's on show makes one curve of several
	// seats, and Add to library puts a measurement with the other curves, to EQ toward a target.
	import Swatch from '../ui/Swatch.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { colorsByStart } from '../../lib/curveColors';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { DISTORTION_FROM_HZ, DISTORTION_TO_HZ, middleLevel, signalToNoise, typicalDistortion, type Measurement } from '../../lib/measure/measurement';
	import type { Measurer } from '../../lib/measure/measurer.svelte';

	let { measurer, onadd }: { measurer: Measurer; onadd: (measurement: Measurement) => void } = $props();

	const NO_VALUE = '-';
	/** Noise this close under the sound makes the measurement shaky. */
	const LOW_SIGNAL_TO_NOISE_DB = 30;
	/** Distortion over this is audible on most sounds. */
	const HIGH_DISTORTION_PERCENT = 1;
	const DISTORTION_TITLE = `Total harmonic distortion, averaged from ${DISTORTION_FROM_HZ} Hz to ${DISTORTION_TO_HZ / 1000} kHz. A cheap mic adds its own, so treat it as rough`;

	let renaming = $state<string | null>(null);
	const colors = $derived(colorsByStart(measurer.measurements.map((measurement) => ({ id: measurement.id, values: measurement.response.length ? [measurement.response.find(Number.isFinite) ?? 0] : DISPLAY_GRID }))));
	const shownCount = $derived(measurer.measurements.filter((measurement) => !measurement.hidden).length);
	const time = (date: Date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const levelText = (measurement: Measurement) => {
		const level = middleLevel(measurement);
		return Number.isFinite(level) ? `${level.toFixed(0)} ${measurement.splCalibrated ? 'dB' : 'dBFS'}` : NO_VALUE;
	};
</script>

<section class="measurement-table stack" aria-label="Measurements">
	<header class="title-row">
		<h2 class="label">Measurements</h2>
		{#if measurer.measurements.length}<span class="aside">{measurer.measurements.length}</span>{/if}
		<button class="control quiet end" disabled={shownCount < 2} title="Average the measurements on show in power, for one curve of several seats" onclick={() => measurer.averageShown()}>Average {shownCount >= 2 ? shownCount : ''} on show</button>
	</header>
	{#if measurer.measurements.length}
		<div class="stack" role="table" aria-label="Measurements">
			<div class="list-row heading" role="row">
				<span class="cell name" role="columnheader">Name</span>
				<span class="cell taken" role="columnheader">Taken</span>
				<span class="cell number" role="columnheader" title="Its level from 500 Hz to 2 kHz">Level</span>
				<span class="cell number" role="columnheader" title={DISTORTION_TITLE}>Distortion</span>
				<span class="cell number" role="columnheader" title="How far the sweep sat over the room's noise. Under {LOW_SIGNAL_TO_NOISE_DB} dB, turn it up or quiet the room">Over noise</span>
				<span class="cell tools" role="columnheader"></span>
			</div>
			{#each measurer.measurements as measurement (measurement.id)}
				{@const distortion = typicalDistortion(measurement)}
				{@const overNoise = signalToNoise(measurement)}
				<div class="list-row action" class:hidden={measurement.hidden} role="row">
					<span class="cell name" role="cell">
						{#if renaming === measurement.id}
							<NumberInput
								kind="text"
								value={measurement.name}
								label="Name"
								onchange={(text) => {
									if (text.trim()) measurer.rename(measurement.id, text.trim());
									renaming = null;
								}}
							/>
						{:else}
							<button class="swatch bare-icon" aria-label={measurement.hidden ? `Show ${measurement.name}` : `Hide ${measurement.name}`} onclick={() => measurer.toggleHidden(measurement.id)}>
								<Swatch color={colors.get(measurement.id) ?? 'var(--text-quiet)'} thick={measurement.averageOf !== null} />
							</button>
							<button class="label" title="Double-click to rename" ondblclick={() => (renaming = measurement.id)}>{measurement.name}</button>
						{/if}
					</span>
					<span class="cell taken quiet" role="cell">{time(measurement.takenAt)}</span>
					<span class="cell number numbers" role="cell">{levelText(measurement)}</span>
					<span class="cell number numbers" role="cell" class:warn={distortion > HIGH_DISTORTION_PERCENT}>{Number.isFinite(distortion) ? `${distortion.toFixed(distortion < 1 ? 2 : 1)}%` : NO_VALUE}</span>
					<span class="cell number numbers" role="cell" class:warn={overNoise < LOW_SIGNAL_TO_NOISE_DB}>{measurement.averageOf ? NO_VALUE : `${overNoise.toFixed(0)} dB`}</span>
					<span class="cell tools" role="cell">
						<button class="bare-icon" onclick={() => onadd(measurement)}>Add to library</button>
						<button class="bare-icon tool" aria-label="Remove {measurement.name}" onclick={() => measurer.remove(measurement.id)}><Icon name="close" size={14} /></button>
					</span>
				</div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.measurement-table {
		flex: 0 1 auto;
		max-height: 40%;
		min-height: 0;
		overflow-y: auto;
		padding: 0 var(--margin) var(--margin);
	}
	h2 {
		margin: 0;
		font: inherit;
	}
	/* The rows are a table: the name takes what's left, and the other cells keep their
	   column's width. */
	.cell {
		flex: none;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.cell.name {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
	}
	.label {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		text-align: left;
	}
	.taken {
		width: 72px;
	}
	.number {
		width: 96px;
		text-align: right;
	}
	.tools {
		width: 152px;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--icon-gap);
	}
	.tool {
		visibility: hidden;
	}
	.list-row:hover .tool,
	.list-row:focus-within .tool {
		visibility: visible;
	}
	.hidden,
	.hidden .quiet,
	.hidden .warn {
		color: var(--text-off);
	}
	.quiet {
		color: var(--text-quiet);
	}
	.warn {
		color: var(--warning-text);
	}
</style>
