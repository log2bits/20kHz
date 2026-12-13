<script lang="ts">
	// A short sample of a curve as drawn: its line in its color and style, or for bounds a small
	// piece of the graph: the plot's black with a panel-colored strip across it, edged top and
	// bottom by 1px lines in the panel outline color.
	const SWATCH_WIDTH = 18;
	const SWATCH_HEIGHT = 8;
	/** The strip's edges, as the centers of 1px lines. */
	const BAND_TOP = 1.5;
	const BAND_BOTTOM = 6.5;
	const clipId = `swatch-${Math.random().toString(36).slice(2)}`;

	let { color, dashed = false, thick = false, band = false, opacity = 1 }: { color: string; dashed?: boolean; thick?: boolean; band?: boolean; opacity?: number } = $props();
</script>

<svg style:opacity={opacity} width={SWATCH_WIDTH} height={SWATCH_HEIGHT} viewBox="0 0 {SWATCH_WIDTH} {SWATCH_HEIGHT}" aria-hidden="true">
	{#if band}
		<clipPath id={clipId}><rect width={SWATCH_WIDTH} height={SWATCH_HEIGHT} rx="2" /></clipPath>
		<g clip-path="url(#{clipId})">
			<rect width={SWATCH_WIDTH} height={SWATCH_HEIGHT} fill="var(--surface-0)" />
			<rect y={BAND_TOP} width={SWATCH_WIDTH} height={BAND_BOTTOM - BAND_TOP} fill="var(--panel-1)" />
			<path d="M0 {BAND_TOP}H{SWATCH_WIDTH}M0 {BAND_BOTTOM}H{SWATCH_WIDTH}" stroke="var(--panel-ring)" />
		</g>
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
