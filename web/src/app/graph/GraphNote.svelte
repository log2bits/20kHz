<script lang="ts" module>
	export const NOTE_LINE_HEIGHT = 17;
</script>

<script lang="ts">
	// Faint bold lines behind the curves, saying what was done to them on the way from raw data
	// to the graph. It's part of the plot, so a saved picture says it too.
	const FONT_SIZE = 12;
	const FAINT_OPACITY = 0.18;

	let { lines, alignRight = false, width = $bindable(0) }: { lines: string[]; alignRight?: boolean; width?: number } = $props();

	let texts = $state<SVGTextElement[]>([]);
	$effect(() => {
		void lines.join('\n');
		width = Math.ceil(Math.max(0, ...texts.filter(Boolean).map((text) => text.getBBox().width)));
	});
</script>

<g class="graph-note" font-size={FONT_SIZE} font-weight="600" fill-opacity={FAINT_OPACITY} style:fill="var(--text-main)" text-anchor={alignRight ? 'end' : 'start'} pointer-events="none">
	{#each lines as line, index (line)}
		<text bind:this={texts[index]} x={alignRight ? width : 0} y={(index + 0.5) * NOTE_LINE_HEIGHT} dy="0.35em">{line}</text>
	{/each}
</g>
