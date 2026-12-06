<script lang="ts">
	// A short sample of a curve as drawn: its line in its color and style, or a shaded strip for bounds.
	const BAND_OPACITY = 0.3;

	let { color, dashed = false, thick = false, band = false }: { color: string; dashed?: boolean; thick?: boolean; band?: boolean } = $props();
</script>

<svg width="18" height="8" viewBox="0 0 18 8" aria-hidden="true">
	{#if band}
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
