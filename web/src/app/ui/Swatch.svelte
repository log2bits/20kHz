<script lang="ts">
	// A short sample of a curve as drawn: its line in its color and style, or a strip for bounds,
	// shaded or hatched with diagonal lines as wide as the gaps between them.
	const BAND_OPACITY = 0.21;
	/** Hatching covers about half the area, so its lines are drawn this much stronger. */
	const HATCH_OPACITY_BOOST = 1.5;
	const HATCH_WIDTH = 1.5;
	/** Stripes run at 45 degrees, so this far apart across the swatch puts a gap as wide as a
	 *  stripe between each. */
	const HATCH_STEP = HATCH_WIDTH * 2 * Math.SQRT2;
	const SWATCH_WIDTH = 18;
	const SWATCH_HEIGHT = 8;
	const hatchLines = Array.from({ length: Math.ceil((SWATCH_WIDTH + SWATCH_HEIGHT) / HATCH_STEP) }, (_, index) => {
		const start = index * HATCH_STEP - SWATCH_HEIGHT;
		return `M${start.toFixed(2)} ${SWATCH_HEIGHT}l${SWATCH_HEIGHT} -${SWATCH_HEIGHT}`;
	}).join('');
	const clipId = `swatch-clip-${Math.random().toString(36).slice(2)}`;

	let { color, dashed = false, thick = false, band = false, opacity = 1 }: { color: string; dashed?: boolean; thick?: boolean; band?: boolean; opacity?: number } = $props();
</script>

<svg style:opacity={opacity} width={SWATCH_WIDTH} height={SWATCH_HEIGHT} viewBox="0 0 {SWATCH_WIDTH} {SWATCH_HEIGHT}" aria-hidden="true">
	{#if band && dashed}
		<clipPath id={clipId}><rect x="1" y="1" width={SWATCH_WIDTH - 2} height={SWATCH_HEIGHT - 2} /></clipPath>
		<path d={hatchLines} stroke={color} stroke-opacity={BAND_OPACITY * HATCH_OPACITY_BOOST} stroke-width={HATCH_WIDTH} clip-path="url(#{clipId})" />
	{:else if band}
		<rect x="1" y="1" width={SWATCH_WIDTH - 2} height={SWATCH_HEIGHT - 2} fill={color} fill-opacity={BAND_OPACITY} />
	{:else}
		<path d="M1 4H17" stroke={color} stroke-width={thick ? 3 : 2} stroke-linecap="round" stroke-dasharray={dashed ? '3 3' : undefined} />
	{/if}
</svg>

<style>
	svg {
		flex: none;
		display: block;
		transition: opacity 120ms ease;
	}
</style>
