<script lang="ts">
	// How a brand's products spread over sound percentiles, worst at the left, as a smooth outline
	// in the percentile colors over a fill that fades out toward the bottom, like the EQ filters'.
	// A thin line marks `mark`, where the brand's average curve would rank among the products.
	import { SPREAD_TOP_LEVEL } from '../../lib/brandPercentiles';
	import { percentileColor } from '../ui/percentileColor';

	let { spread, mark, width, height }: { spread: string; mark: number; width: number; height: number } = $props();

	const SPREAD_BASE = 36;
	const TOP_PERCENTILE = 99;
	const OUTLINE_WIDTH = 1.5;
	/** Keeps the outline inside the box at the top and bottom. */
	const INSET = OUTLINE_WIDTH / 2;
	/** How opaque the fill is at the top. */
	const TOP_FILL = 0.55;
	/** Enough stops that the ramp reads as smooth. */
	const RAMP_STOPS = 16;
	/** How much each bend pulls toward its neighbors, as a Catmull-Rom curve does. */
	const SMOOTHING = 1 / 6;

	const id = $props.id();
	const stops = Array.from({ length: RAMP_STOPS }, (_, index) => index / (RAMP_STOPS - 1));

	const outline = $derived.by(() => {
		const levels = [...spread].map((digit) => parseInt(digit, SPREAD_BASE) / SPREAD_TOP_LEVEL);
		const last = levels.length - 1;
		const points = levels.map((level, index) => [(index / last) * width, height - INSET - level * (height - 2 * INSET)]);
		const at = (index: number) => points[Math.max(0, Math.min(last, index))];
		const bends = points.slice(1).map(([x, y], step) => {
			const [beforeX, beforeY] = at(step - 1);
			const [startX, startY] = at(step);
			const [afterX, afterY] = at(step + 2);
			const first = [startX + (x - beforeX) * SMOOTHING, startY + (y - beforeY) * SMOOTHING];
			const second = [x - (afterX - startX) * SMOOTHING, y - (afterY - startY) * SMOOTHING];
			return `C${first.map((value) => value.toFixed(1))} ${second.map((value) => value.toFixed(1))} ${x.toFixed(1)},${y.toFixed(1)}`;
		});
		return `M${points[0].map((value) => value.toFixed(1))} ${bends.join(' ')}`;
	});
	const markX = $derived((mark / TOP_PERCENTILE) * width);
</script>

<svg {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
	<defs>
		<linearGradient id="{id}-ramp" gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0">
			{#each stops as offset (offset)}
				<stop {offset} style:stop-color={percentileColor(offset * TOP_PERCENTILE)} />
			{/each}
		</linearGradient>
		<linearGradient id="{id}-fade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
			<stop offset="0" stop-color="white" stop-opacity={TOP_FILL} />
			<stop offset="1" stop-color="white" stop-opacity="0" />
		</linearGradient>
		<mask id="{id}-mask" maskUnits="userSpaceOnUse" x="0" y="0" {width} {height}>
			<rect {width} {height} fill="url(#{id}-fade)" />
		</mask>
	</defs>
	<path d="{outline} L{width},{height} L0,{height} Z" fill="url(#{id}-ramp)" mask="url(#{id}-mask)" />
	<line class="mark" x1={markX} x2={markX} y1="0" y2={height} />
	<path d={outline} fill="none" stroke="url(#{id}-ramp)" stroke-width={OUTLINE_WIDTH} stroke-linejoin="round" stroke-linecap="round" />
</svg>

<style>
	svg {
		display: block;
		overflow: visible;
	}
	.mark {
		stroke: var(--text-quiet);
		stroke-width: 1;
		stroke-dasharray: 2 2;
	}
</style>
