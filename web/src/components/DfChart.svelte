<script lang="ts">
	import { FREQUENCY_TICKS, formatFrequency, frequencyScale, levelScale, nearestIndex } from '../lib/plot';
	import type { NamedCurve } from '../lib/types';

	/** Every DF the app ships, leveled together, with a readout of each at the hovered frequency. */
	let { fields }: { fields: NamedCurve[] } = $props();

	const HEIGHT = 340;
	const MARGIN = { top: 12, right: 12, bottom: 28, left: 40 };
	/** DFs agree below 1 kHz, so leveling there lines up the parts that differ. */
	const LEVEL_FROM_HZ = 300;
	const LEVEL_TO_HZ = 1000;
	const LEVEL_STEP_DB = 5;

	let width = $state(0);
	let hoverHz = $state<number | null>(null);

	const leveled = $derived(
		fields.map((field) => {
			const { frequencies, values } = field.curve;
			const band = values.filter((_, index) => frequencies[index] >= LEVEL_FROM_HZ && frequencies[index] <= LEVEL_TO_HZ);
			const level = band.reduce((sum, value) => sum + value, 0) / band.length;
			return { name: field.name, frequencies, values: values.map((value) => value - level) };
		}),
	);
	const plotWidth = $derived(Math.max(0, width - MARGIN.left - MARGIN.right));
	const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
	const levelDomain = $derived.by((): [number, number] => {
		const all = leveled.flatMap((field) => field.values);
		return [Math.floor(Math.min(...all) / LEVEL_STEP_DB) * LEVEL_STEP_DB, Math.ceil(Math.max(...all) / LEVEL_STEP_DB) * LEVEL_STEP_DB];
	});
	const xScale = $derived(frequencyScale(plotWidth));
	const yScale = $derived(levelScale(levelDomain, plotHeight));
	const levelTicks = $derived.by(() => {
		const ticks = [];
		for (let level = levelDomain[0]; level <= levelDomain[1]; level += LEVEL_STEP_DB) ticks.push(level);
		return ticks;
	});

	function path(frequencies: number[], values: number[]): string {
		return frequencies.map((frequency, index) => `${index ? 'L' : 'M'}${xScale(frequency).toFixed(1)},${yScale(values[index]).toFixed(1)}`).join('');
	}

	function pointerMove(event: PointerEvent) {
		const box = (event.currentTarget as SVGElement).getBoundingClientRect();
		const x = event.clientX - box.left - MARGIN.left;
		hoverHz = x >= 0 && x <= plotWidth ? xScale.invert(x) : null;
	}

	function valueAt(field: { frequencies: number[]; values: number[] }, frequency: number): number {
		return field.values[nearestIndex(field.frequencies, frequency)];
	}
</script>

<figure>
	<div class="plot" bind:clientWidth={width}>
		{#if width}
			<svg {width} height={HEIGHT} onpointermove={pointerMove} onpointerleave={() => (hoverHz = null)} role="img" aria-label="The DFs the app uses, leveled at {LEVEL_FROM_HZ} Hz to {LEVEL_TO_HZ / 1000} kHz">
				<g transform="translate({MARGIN.left},{MARGIN.top})">
					{#each FREQUENCY_TICKS as tick (tick)}
						<line class="grid" x1={xScale(tick)} x2={xScale(tick)} y2={plotHeight} />
						<text class="tick" x={xScale(tick)} y={plotHeight + 18} text-anchor="middle">{formatFrequency(tick)}</text>
					{/each}
					{#each levelTicks as tick (tick)}
						<line class="grid" class:zero={tick === 0} x2={plotWidth} y1={yScale(tick)} y2={yScale(tick)} />
						<text class="tick" x={-8} y={yScale(tick) + 4} text-anchor="end">{tick}</text>
					{/each}
					{#each leveled as field, index (field.name)}
						<path d={path(field.frequencies, field.values)} style="stroke: var(--curve-{index + 1})" />
					{/each}
					{#if hoverHz !== null}
						<line class="cursor" x1={xScale(hoverHz)} x2={xScale(hoverHz)} y2={plotHeight} />
					{/if}
				</g>
			</svg>
		{/if}
	</div>
	<figcaption>
		<span class="readout-hz mono">{hoverHz === null ? 'dB, hover for values' : `${formatFrequency(hoverHz)} Hz`}</span>
		{#each leveled as field, index (field.name)}
			<span class="key">
				<span class="swatch" style="background: var(--curve-{index + 1})"></span>
				{field.name}
				{#if hoverHz !== null}<span class="mono">{valueAt(field, hoverHz).toFixed(1)}</span>{/if}
			</span>
		{/each}
	</figcaption>
</figure>

<style>
	figure {
		margin: 20px 0;
	}
	.plot {
		width: 100%;
	}
	svg {
		display: block;
		touch-action: pan-y;
	}
	path {
		fill: none;
		stroke-width: 1.8;
	}
	.grid {
		stroke: var(--grid);
	}
	.grid.zero {
		stroke: var(--border);
	}
	.cursor {
		stroke: var(--muted);
		stroke-dasharray: 3 3;
	}
	.tick {
		fill: var(--muted);
		font-size: var(--text-small);
	}
	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		font-size: var(--text-body);
		color: var(--text-secondary);
	}
	.readout-hz {
		color: var(--muted);
		min-width: 9em;
	}
	.key {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.swatch {
		width: 14px;
		height: 3px;
		border-radius: 2px;
	}
</style>
