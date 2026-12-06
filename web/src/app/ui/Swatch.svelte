<script lang="ts">
	// A short sample of a curve as drawn: its line in its color and style, or a strip for bounds,
	// shaded or hatched with diagonal lines.
	const BAND_OPACITY = 0.3;
	const HATCH_OPACITY = 0.8;
	const HATCH_LINES = 'M2 7 7 2M6 7 11 2M10 7 15 2M14 7 17 4';

	let { color, dashed = false, thick = false, band = false }: { color: string; dashed?: boolean; thick?: boolean; band?: boolean } = $props();
</script>

<svg width="18" height="8" viewBox="0 0 18 8" aria-hidden="true">
	{#if band && dashed}
		<path d={HATCH_LINES} stroke={color} stroke-opacity={HATCH_OPACITY} stroke-width="1.2" />
	{:else if band}
		<rect x="1" y="1" width="16" height="6" fill={color} fill-opacity={BAND_OPACITY} />
	{:else}
		<path d="M1 4H17" stroke={color} stroke-width={thick ? 3 : 2} stroke-linecap="round" stroke-dasharray={dashed ? '3 3' : undefined} />
	{/if}
</svg>

<style>
	svg {
		flex: none;
		display: block;
	}
</style>
