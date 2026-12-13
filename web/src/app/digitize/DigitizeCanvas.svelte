<script lang="ts">
	// The picture with the axis marks, the traced line and its gaps drawn on it. Dragging a mark
	// moves it. Otherwise the tool decides: Pick reads the line's color where it's clicked, Draw
	// draws the line in by hand, and Erase takes it out.
	import type { Digitizer } from '../../lib/digitize/digitizer.svelte';

	let { digitizer }: { digitizer: Digitizer } = $props();

	/** Labels and lines keep this size on screen however the picture is scaled. */
	const LABEL_PX = 11;
	const LABEL_PAD_PX = 4;
	const HIT_PX = 10;
	const LINE_PX = 1.5;
	const TRACE_PX = 2;

	let svg = $state<SVGSVGElement | null>(null);
	let shownWidth = $state(1);
	const picture = $derived(digitizer.picture);
	const width = $derived(picture?.data.width ?? 1);
	const height = $derived(picture?.data.height ?? 1);
	/** Image pixels per screen pixel. */
	const scale = $derived(width / shownWidth);

	type Mark = { axis: 'frequency' | 'level'; index: 0 | 1 };
	let dragging = $state<Mark | null>(null);
	let last: { x: number; y: number } | null = null;

	function imagePoint(event: PointerEvent): { x: number; y: number } {
		const matrix = svg!.getScreenCTM()!.inverse();
		const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
		return { x: Math.min(width - 1, Math.max(0, point.x)), y: Math.min(height - 1, Math.max(0, point.y)) };
	}

	function startMark(event: PointerEvent, mark: Mark) {
		event.stopPropagation();
		dragging = mark;
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
	}

	function down(event: PointerEvent) {
		if (!picture) return;
		const point = imagePoint(event);
		if (digitizer.tool === 'pick') return digitizer.pickColor(point.x, point.y);
		last = point;
		svg!.setPointerCapture(event.pointerId);
		if (digitizer.tool === 'draw') digitizer.draw(point.x, point.y, point.x, point.y);
		else digitizer.erase(point.x, point.x);
	}

	function move(event: PointerEvent) {
		if (!picture) return;
		const point = imagePoint(event);
		if (dragging) {
			const mark = digitizer.axes[dragging.axis][dragging.index];
			mark.pixel = Math.round(dragging.axis === 'frequency' ? point.x : point.y);
			return;
		}
		if (!last) return;
		if (digitizer.tool === 'draw') digitizer.draw(last.x, last.y, point.x, point.y);
		else if (digitizer.tool === 'erase') digitizer.erase(last.x, point.x);
		last = point;
	}

	function up() {
		dragging = null;
		last = null;
	}

	const tracedPath = $derived.by(() => {
		const columns = digitizer.columns;
		if (!columns) return '';
		let path = '';
		let drawing = false;
		columns.forEach((y, x) => {
			if (y === null) return (drawing = false);
			path += `${drawing ? 'L' : 'M'}${x},${y.toFixed(1)}`;
			drawing = true;
		});
		return path;
	});

	const unitOf = (axis: Mark['axis']) => (axis === 'frequency' ? 'Hz' : 'dB');
	const MARKS: Mark[] = [
		{ axis: 'frequency', index: 0 },
		{ axis: 'frequency', index: 1 },
		{ axis: 'level', index: 0 },
		{ axis: 'level', index: 1 },
	];
</script>

<div class="digitize-canvas" class:pick={digitizer.tool === 'pick'} bind:clientWidth={shownWidth}>
	{#if picture}
		<svg bind:this={svg} viewBox="0 0 {width} {height}" role="application" aria-label="The picture to trace" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
			<image href={picture.url} {width} {height} />
			{#each digitizer.gaps as [from, to] (from)}
				<rect class="gap" x={from} y="0" width={to - from + 1} {height} />
			{/each}
			<path class="traced" d={tracedPath} stroke-width={TRACE_PX * scale} />
			{#each MARKS as mark (mark.axis + mark.index)}
				{@const { pixel, value } = digitizer.axes[mark.axis][mark.index]}
				{@const vertical = mark.axis === 'frequency'}
				{@const label = `${value} ${unitOf(mark.axis)}`}
				{@const labelWidth = (label.length * 0.62 * LABEL_PX + 2 * LABEL_PAD_PX) * scale}
				<g class="mark" role="slider" aria-label="{vertical ? 'Frequency' : 'Level'} mark at {label}" aria-valuenow={pixel} tabindex="-1" onpointerdown={(event) => startMark(event, mark)}>
					{#if vertical}
						<line x1={pixel} x2={pixel} y1="0" y2={height} stroke-width={HIT_PX * scale} class="hit" />
						<line x1={pixel} x2={pixel} y1="0" y2={height} stroke-width={LINE_PX * scale} />
						<rect x={pixel - labelWidth / 2} y={height - (LABEL_PX + 3 * LABEL_PAD_PX) * scale} width={labelWidth} height={(LABEL_PX + 2 * LABEL_PAD_PX) * scale} rx={3 * scale} />
						<text x={pixel} y={height - (2 * LABEL_PAD_PX + 1) * scale} font-size={LABEL_PX * scale} text-anchor="middle">{label}</text>
					{:else}
						<line x1="0" x2={width} y1={pixel} y2={pixel} stroke-width={HIT_PX * scale} class="hit" />
						<line x1="0" x2={width} y1={pixel} y2={pixel} stroke-width={LINE_PX * scale} />
						<rect x={LABEL_PAD_PX * scale} y={pixel - (LABEL_PX + 2 * LABEL_PAD_PX) * scale - 2 * scale} width={labelWidth} height={(LABEL_PX + 2 * LABEL_PAD_PX) * scale} rx={3 * scale} />
						<text x={LABEL_PAD_PX * scale + labelWidth / 2} y={pixel - (LABEL_PAD_PX + 3) * scale} font-size={LABEL_PX * scale} text-anchor="middle">{label}</text>
					{/if}
				</g>
			{/each}
		</svg>
	{:else}
		<p class="empty note">Drop a screenshot of a frequency response graph here, or paste one with Ctrl+V.</p>
	{/if}
</div>

<style>
	.digitize-canvas {
		flex: 1;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: calc(var(--group) + var(--margin));
	}
	svg {
		max-width: 100%;
		max-height: 100%;
		cursor: crosshair;
		touch-action: none;
	}
	.mark {
		cursor: grab;
	}
	.mark line {
		stroke: var(--accent);
	}
	.mark line.hit {
		stroke: transparent;
	}
	.mark rect {
		fill: var(--accent);
	}
	.mark text {
		fill: #000;
		font-family: var(--font-numbers);
		pointer-events: none;
	}
	.traced {
		fill: none;
		stroke: var(--accent);
		stroke-linejoin: round;
	}
	.gap {
		fill: var(--warning-text);
		opacity: 0.18;
		pointer-events: none;
	}
	.empty {
		max-width: 320px;
		text-align: center;
	}
</style>
