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

<section class="measurement-table" aria-label="Measurements">
	<header>
		<h2 class="section-title">Measurements</h2>
		{#if measurer.measurements.length}<span class="quiet">{measurer.measurements.length}</span>{/if}
		<button class="text-button average" disabled={shownCount < 2} title="Average the measurements on show in power, for one curve of several seats" onclick={() => measurer.averageShown()}>Average {shownCount >= 2 ? shownCount : ''} on show</button>
	</header>
	{#if measurer.measurements.length}
		<table>
			<thead>
				<tr>
					<th class="name">Name</th>
					<th class="taken">Taken</th>
					<th class="number" title="Its level from 500 Hz to 2 kHz">Level</th>
					<th class="number" title={DISTORTION_TITLE}>Distortion</th>
					<th class="number" title="How far the sweep sat over the room's noise. Under {LOW_SIGNAL_TO_NOISE_DB} dB, turn it up or quiet the room">Over noise</th>
					<th class="tools"></th>
				</tr>
			</thead>
			<tbody>
				{#each measurer.measurements as measurement (measurement.id)}
					{@const distortion = typicalDistortion(measurement)}
					{@const overNoise = signalToNoise(measurement)}
					<tr class:hidden={measurement.hidden}>
						<td class="name">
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
								<span class="name-cell">
								<button class="swatch" aria-label={measurement.hidden ? `Show ${measurement.name}` : `Hide ${measurement.name}`} onclick={() => measurer.toggleHidden(measurement.id)}>
									<Swatch color={colors.get(measurement.id) ?? 'var(--text-quiet)'} thick={measurement.averageOf !== null} />
								</button>
								<button class="label" title="Double-click to rename" ondblclick={() => (renaming = measurement.id)}>{measurement.name}</button>
								</span>
							{/if}
						</td>
						<td class="taken quiet">{time(measurement.takenAt)}</td>
						<td class="number numbers">{levelText(measurement)}</td>
						<td class="number numbers" class:warn={distortion > HIGH_DISTORTION_PERCENT}>{Number.isFinite(distortion) ? `${distortion.toFixed(distortion < 1 ? 2 : 1)}%` : NO_VALUE}</td>
						<td class="number numbers" class:warn={overNoise < LOW_SIGNAL_TO_NOISE_DB}>{measurement.averageOf ? NO_VALUE : `${overNoise.toFixed(0)} dB`}</td>
						<td class="tools">
							<button class="text-button" onclick={() => onadd(measurement)}>Add to library</button>
							<button class="bare-icon tool" aria-label="Remove {measurement.name}" onclick={() => measurer.remove(measurement.id)}><Icon name="close" size={14} /></button>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</section>

<style>
	.measurement-table {
		flex: 0 1 auto;
		max-height: 40%;
		overflow-y: auto;
		padding: 8px 12px 12px 16px;
	}
	header {
		display: flex;
		align-items: baseline;
		gap: var(--space-4);
		padding: 0 8px var(--space-3);
	}
	h2 {
		margin: 0;
	}
	.average {
		margin-left: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th {
		height: var(--row-height);
		padding: 0 8px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-quiet);
		font-weight: 400;
		text-align: left;
	}
	td {
		height: var(--row-height);
		padding: 0 8px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	tbody tr:hover {
		background: var(--surface-hover);
	}
	.name {
		width: 34%;
	}
	.name-cell {
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}
	.swatch,
	.label {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
	}
	.swatch {
		display: flex;
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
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
		width: 150px;
		text-align: right;
	}
	.tool {
		visibility: hidden;
		vertical-align: middle;
	}
	tr:hover .tool,
	tr:focus-within .tool {
		visibility: visible;
	}
	.hidden td {
		color: var(--text-off);
	}
	.quiet {
		color: var(--text-quiet);
	}
	.warn {
		color: var(--warning-text);
	}
</style>
