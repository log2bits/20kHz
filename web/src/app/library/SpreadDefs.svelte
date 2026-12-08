<script lang="ts">
	// The gradients every BrandSpread draws with, defined once for the whole list: the sound
	// percentile ramp from left to right, and a fill that fades out toward the bottom like the
	// EQ filters' does.
	import { percentileColor } from '../ui/percentileColor';
	import { SPREAD_FADE_ID, SPREAD_HEIGHT, SPREAD_RAMP_ID, SPREAD_WIDTH } from './spread';

	/** Enough stops that the ramp reads as smooth across the spread. */
	const RAMP_STOPS = 16;
	const TOP_PERCENTILE = 99;
	/** How opaque the fill is at the top of the spread. */
	const TOP_FILL = 0.55;
	const stops = Array.from({ length: RAMP_STOPS }, (_, index) => index / (RAMP_STOPS - 1));
</script>

<svg class="defs" width="0" height="0" aria-hidden="true">
	<defs>
		<linearGradient id={SPREAD_RAMP_ID} gradientUnits="userSpaceOnUse" x1="0" x2={SPREAD_WIDTH} y1="0" y2="0">
			{#each stops as offset (offset)}
				<stop {offset} style:stop-color={percentileColor(offset * TOP_PERCENTILE)} />
			{/each}
		</linearGradient>
		<linearGradient id="{SPREAD_FADE_ID}-gradient" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={SPREAD_HEIGHT}>
			<stop offset="0" stop-color="white" stop-opacity={TOP_FILL} />
			<stop offset="1" stop-color="white" stop-opacity="0" />
		</linearGradient>
		<mask id={SPREAD_FADE_ID} maskUnits="userSpaceOnUse" x="0" y="0" width={SPREAD_WIDTH} height={SPREAD_HEIGHT}>
			<rect width={SPREAD_WIDTH} height={SPREAD_HEIGHT} fill="url(#{SPREAD_FADE_ID}-gradient)" />
		</mask>
	</defs>
</svg>

<style>
	/* Hidden by size, since a display: none SVG's gradients don't draw anywhere. */
	.defs {
		position: absolute;
	}
</style>
