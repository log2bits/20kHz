<script lang="ts">
	// How a brand's products spread over sound percentiles, worst at the left, as a smooth outline
	// in the percentile colors over a fill that fades out toward the bottom.
	import { SPREAD_TOP_LEVEL } from '../../lib/brandPercentiles';
	import { SPREAD_FADE_ID, SPREAD_HEIGHT, SPREAD_RAMP_ID, SPREAD_WIDTH } from './spread';

	let { spread }: { spread: string } = $props();

	const SPREAD_BASE = 36;
	const OUTLINE_WIDTH = 1.25;
	/** Keeps the outline inside the box at the top and bottom. */
	const INSET = OUTLINE_WIDTH / 2;

	const outline = $derived.by(() => {
		const levels = [...spread].map((digit) => parseInt(digit, SPREAD_BASE) / SPREAD_TOP_LEVEL);
		const last = levels.length - 1;
		const points = levels.map((level, index) => `${((index / last) * SPREAD_WIDTH).toFixed(1)},${(SPREAD_HEIGHT - INSET - level * (SPREAD_HEIGHT - 2 * INSET)).toFixed(1)}`);
		return `M${points.join(' L')}`;
	});
</script>

<svg width={SPREAD_WIDTH} height={SPREAD_HEIGHT} viewBox="0 0 {SPREAD_WIDTH} {SPREAD_HEIGHT}" aria-hidden="true">
	<path d="{outline} L{SPREAD_WIDTH},{SPREAD_HEIGHT} L0,{SPREAD_HEIGHT} Z" fill="url(#{SPREAD_RAMP_ID})" mask="url(#{SPREAD_FADE_ID})" />
	<path d={outline} fill="none" stroke="url(#{SPREAD_RAMP_ID})" stroke-width={OUTLINE_WIDTH} stroke-linejoin="round" stroke-linecap="round" />
</svg>

<style>
	svg {
		display: block;
		overflow: visible;
	}
</style>
