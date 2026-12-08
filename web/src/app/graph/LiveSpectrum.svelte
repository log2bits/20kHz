<script lang="ts">
	// What's playing, drawn every frame under the graph's lines as a faint filled shape. It
	// shares the graph's frequencies, but its levels are dB full scale on a scale of its own,
	// since music swings far wider than the few dB a headphone's curve does. A caption says so.
	import { resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		x,
		width,
		height,
	}: {
		read: (frequencies: number[]) => (number | null)[] | null;
		x: ScaleLogarithmic<number, number>;
		width: number;
		height: number;
	} = $props();

	/** The top and bottom of the plot, in dBFS per sixth of an octave. A loud master's bass
	 *  reaches near the top, and a quiet passage still shows. */
	const TOP_DBFS = -12;
	const BOTTOM_DBFS = -84;
	const CAPTION = `Spectrum, ${TOP_DBFS} to ${BOTTOM_DBFS} dBFS`;
	const CAPTION_LEFT = 44;
	const CAPTION_ABOVE_BOTTOM = 26;
	const CAPTION_OPACITY = 0.6;
	const CAPTION_SIZE = 11;
	const levelY = (level: number) => (height * (TOP_DBFS - level)) / (TOP_DBFS - BOTTOM_DBFS);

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
		const style = getComputedStyle(canvas!);
		const color = resolvedColor('var(--text-main)', style);
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		let frame = requestAnimationFrame(function draw() {
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			const levels = read(FREQUENCIES);
			if (levels) paint(context, levels, color, font);
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});

	function paint(context: CanvasRenderingContext2D, levels: (number | null)[], color: string, font: string) {
		const path = new Path2D();
		let first: number | null = null;
		let last = 0;
		levels.forEach((level, index) => {
			if (level === null) return;
			const px = x(FREQUENCIES[index]);
			const py = levelY(level);
			if (first === null) {
				first = px;
				path.moveTo(px, py);
			} else path.lineTo(px, py);
			last = px;
		});
		if (first === null) return;
		context.font = font;
		context.fillStyle = color;
		context.globalAlpha = CAPTION_OPACITY;
		context.fillText(CAPTION, CAPTION_LEFT, height - CAPTION_ABOVE_BOTTOM);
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
