<script lang="ts">
	// A tiny graph of a tone curve against the middle of the preference bounds: the faint band is
	// the bounds, the dashed line their middle. Its scale fits the whole of the bounds with some room
	// past them, so it's the same on every card of a kind and two cards compare at a glance.
	// Hovering a band names it.
	import { bandWord, type BandLevel } from '../../lib/soundProfile';
	import type { ToneCurve } from '../../lib/soundPercentile';

	let { tone, bands, width, height = 56 }: { tone: ToneCurve; bands: BandLevel[]; width: number; height?: number } = $props();

	/** The graph reaches this far past the widest part of the bounds, as a share of it. Past
	 *  that, the curve is clipped. */
	const ROOM_PAST_BOUNDS = 0.5;
	const LOWEST_HZ = 20;
	const HIGHEST_HZ = 20000;
	const AXIS_BANDS = ['Bass', 'Mids', 'Treble'];

	let hovered = $state.raw<BandLevel | null>(null);

	const rangeDb = $derived(Math.max(...tone.halfWidths) * (1 + ROOM_PAST_BOUNDS));
	const x = (frequency: number) => (Math.log(frequency / LOWEST_HZ) / Math.log(HIGHEST_HZ / LOWEST_HZ)) * width;
	const y = (level: number) => height / 2 - (Math.max(-rangeDb, Math.min(rangeDb, level)) / rangeDb) * (height / 2);

	const line = $derived(tone.frequencies.map((frequency, index) => `${index === 0 ? 'M' : 'L'}${x(frequency).toFixed(1)},${y(tone.levels[index]).toFixed(1)}`).join(''));
	const boundsArea = $derived.by(() => {
		const top = tone.frequencies.map((frequency, index) => `${x(frequency).toFixed(1)},${y(tone.halfWidths[index]).toFixed(1)}`);
		const bottom = tone.frequencies.map((frequency, index) => `${x(frequency).toFixed(1)},${y(-tone.halfWidths[index]).toFixed(1)}`).reverse();
		return `M${top.join('L')}L${bottom.join('L')}Z`;
	});

	/** Like "Upper mids, +4.2 dB, shouty". */
	function hoveredText(band: BandLevel): string {
		const level = band.level === null ? '' : `, ${band.level > 0 ? '+' : ''}${band.level.toFixed(1)} dB`;
		return `${band.band.name}${level}, ${bandWord(band)}`;
	}
</script>

<svg {width} {height} viewBox="0 0 {width} {height}" role="img" aria-label="Tone against what most people like">
	<path d={boundsArea} class="bounds" />
	{#if hovered}<rect class="hovered" x={x(hovered.band.from)} width={x(hovered.band.to) - x(hovered.band.from)} {height} />{/if}
	<line class="middle" x1="0" x2={width} y1={height / 2} y2={height / 2} />
	<path d={line} class="tone" />
	{#each bands as band (band.band.name)}
		<rect
			role="presentation"
			class="hit"
			x={x(band.band.from)}
			width={x(band.band.to) - x(band.band.from)}
			{height}
			onpointerenter={() => (hovered = band)}
			onpointerleave={() => hovered === band && (hovered = null)}
		/>
	{/each}
</svg>
<div class="caption">
	{#if hovered}
		<span>{hoveredText(hovered)}</span>
	{:else}
		{#each AXIS_BANDS as name (name)}<span>{name}</span>{/each}
	{/if}
</div>

<style>
	svg {
		display: block;
	}
	.bounds {
		fill: var(--text-main);
		opacity: 0.07;
	}
	.hovered {
		fill: var(--accent);
		opacity: 0.12;
	}
	.middle {
		stroke: var(--text-off);
		stroke-dasharray: 2 2;
	}
	.tone {
		fill: none;
		stroke: var(--accent);
		stroke-width: 1.5;
		stroke-linejoin: round;
	}
	.hit {
		fill: transparent;
	}
	.caption {
		display: flex;
		justify-content: space-between;
		height: 16px;
		margin-top: 2px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
