<script lang="ts">
	// A small copy of the Library's graph in the canvas corner, so a change to a node shows up
	// without leaving Nodes.
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { FREQUENCY_RANGE } from '../../lib/plot';
	import type { Library } from '../../lib/library.svelte';

	let { library }: { library: Library } = $props();

	const WIDTH = 300;
	const HEIGHT = 130;
	const DOMAIN_STEP_DB = 5;
	const SMALLEST_SPAN_DB = 20;
	const LARGEST_SPAN_DB = 40;
	const FAINT_OPACITY = 0.4;
	/** Rig noise and rolloff past here can swing 30 dB, so the scale is fit below it. */
	const FIT_TOP_HZ = 10000;
	const fitted = DISPLAY_GRID.map((frequency) => frequency <= FIT_TOP_HZ);

	const logLow = Math.log10(FREQUENCY_RANGE[0]);
	const logSpan = Math.log10(FREQUENCY_RANGE[1]) - logLow;
	const xs = DISPLAY_GRID.map((frequency) => ((Math.log10(frequency) - logLow) / logSpan) * WIDTH);

	const lines = $derived.by(() => {
		const flat = library.flatId ? library.drawn.get(library.flatId)?.values : undefined;
		return library.items.flatMap((item) => {
			const drawn = library.drawn.get(item.id);
			const display = library.shownAs(item);
			if (!drawn || display === 'hidden' || drawn.error) return [];
			const relative = (values: number[]) => (flat ? values.map((value, index) => value - flat[index]) : values);
			const traces = drawn.upper && drawn.lower ? [drawn.upper, drawn.lower] : [drawn.values];
			return traces.map((values, index) => ({ key: `${item.id}:${index}`, values: relative(values), color: library.colorOf(item), faint: display === 'faint' || item.kind === 'bounds', dashed: item.dashed }));
		});
	});

	const domain = $derived.by(() => {
		const all = lines.flatMap((line) => line.values.filter((value, index) => fitted[index] && Number.isFinite(value)));
		if (all.length === 0) return [-SMALLEST_SPAN_DB / 2, SMALLEST_SPAN_DB / 2];
		const high = Math.ceil(Math.max(...all) / DOMAIN_STEP_DB) * DOMAIN_STEP_DB;
		const low = Math.max(Math.floor(Math.min(...all) / DOMAIN_STEP_DB) * DOMAIN_STEP_DB, high - LARGEST_SPAN_DB);
		return high - low < SMALLEST_SPAN_DB ? [high - SMALLEST_SPAN_DB, high] : [low, high];
	});

	function yOf(value: number): number {
		const [low, high] = domain;
		return HEIGHT - ((value - low) / (high - low)) * HEIGHT;
	}

	function pathOf(values: number[]): string {
		let path = '';
		let drawing = false;
		values.forEach((value, index) => {
			if (!Number.isFinite(value)) {
				drawing = false;
				return;
			}
			path += `${drawing ? 'L' : 'M'}${xs[index].toFixed(1)} ${yOf(value).toFixed(1)}`;
			drawing = true;
		});
		return path;
	}
</script>

<div class="preview">
	<div class="title">Graph preview</div>
	<svg viewBox="0 0 {WIDTH} {HEIGHT}" preserveAspectRatio="none" aria-label="The curves on the graph">
		<line class="zero" x1="0" x2={WIDTH} y1={yOf(0)} y2={yOf(0)} />
		{#each lines as line (line.key)}
			<path d={pathOf(line.values)} stroke={line.color} stroke-opacity={line.faint ? FAINT_OPACITY : 1} stroke-dasharray={line.dashed ? '4 3' : undefined} />
		{/each}
	</svg>
</div>

<style>
	.preview {
		position: absolute;
		right: 16px;
		bottom: 16px;
		width: 320px;
		--preview-height: 130px;
		padding: 8px 10px 10px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		pointer-events: none;
	}
	.title {
		margin-bottom: 6px;
		color: var(--text-quiet);
		font-size: var(--size-caption);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	svg {
		display: block;
		width: 100%;
		height: var(--preview-height);
	}
	path {
		fill: none;
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.zero {
		stroke: var(--line-strong);
		vector-effect: non-scaling-stroke;
	}
</style>
