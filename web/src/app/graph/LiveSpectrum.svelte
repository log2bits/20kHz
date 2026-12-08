<script lang="ts">
	// What's playing, drawn every frame under the graph's lines as a faint filled shape. It sits
	// on the graph's own scales, centered on 0 dB.
	import { resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLinear, ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		x,
		y,
		width,
		height,
	}: {
		read: (frequencies: number[]) => (number | null)[] | null;
		x: ScaleLogarithmic<number, number>;
		y: ScaleLinear<number, number>;
		width: number;
		height: number;
	} = $props();

	/** A point every twelfth of an octave is finer than the eye can follow while it moves. */
	const POINTS_PER_OCTAVE = 12;
	const FROM_HZ = 20;
	const TO_HZ = 20000;
	const LINE_OPACITY = 0.22;
	const FILL_OPACITY = 0.04;
	const FREQUENCIES = Array.from({ length: Math.round(Math.log2(TO_HZ / FROM_HZ) * POINTS_PER_OCTAVE) + 1 }, (_, index) => FROM_HZ * 2 ** (index / POINTS_PER_OCTAVE));

	let canvas = $state<HTMLCanvasElement | null>(null);
	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		void theme.current;
		const color = resolvedColor('var(--text-main)', getComputedStyle(canvas!));
		let frame = requestAnimationFrame(function draw() {
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			const levels = read(FREQUENCIES);
			if (levels) paint(context, levels, color);
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});

	function paint(context: CanvasRenderingContext2D, levels: (number | null)[], color: string) {
		const path = new Path2D();
		let first: number | null = null;
		let last = 0;
		levels.forEach((level, index) => {
			if (level === null) return;
			const px = x(FREQUENCIES[index]);
			const py = y(level);
			if (first === null) {
				first = px;
				path.moveTo(px, py);
			} else path.lineTo(px, py);
			last = px;
		});
		if (first === null) return;
		context.strokeStyle = color;
		context.globalAlpha = LINE_OPACITY;
		context.lineWidth = 1;
		context.stroke(path);
		path.lineTo(last, height);
		path.lineTo(first, height);
		path.closePath();
		context.fillStyle = color;
		context.globalAlpha = FILL_OPACITY;
		context.fill(path);
		context.globalAlpha = 1;
	}
</script>

<canvas bind:this={canvas} width={Math.round(width * pixelRatio)} height={Math.round(height * pixelRatio)}></canvas>
