<script lang="ts">
	// What's playing, drawn every frame under the graph's lines as a faint filled shape. It
	// shares the graph's frequencies, but its levels are dB full scale on a scale of its own,
	// since music swings far wider than the few dB a headphone's curve does. A caption says so.
	// It has a point for every pixel, and silence sits on the graph's bottom edge.
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		x,
		width,
		height,
	}: {
		read: (frequencies: Float64Array, levels: Float32Array) => boolean;
		x: ScaleLogarithmic<number, number>;
		width: number;
		height: number;
	} = $props();

	/** The top and bottom of the plot, in dBFS per sixth of an octave. A loud master's bass
	 *  reaches near the top, and quiet treble still clears the bottom. */
	const TOP_DBFS = 0;
	const BOTTOM_DBFS = -100;
	const CAPTION = `Spectrum, ${TOP_DBFS} to ${BOTTOM_DBFS} dBFS`;
	const CAPTION_LEFT = 44;
	const CAPTION_ABOVE_BOTTOM = 26;
	const CAPTION_OPACITY = 0.6;
	const CAPTION_SIZE = 11;
	const LINE_OPACITY = 0.3;
	const LINE_WIDTH = 1.25;
	/** The fill fades from this under the line to nothing at the bottom. */
	const FILL_TOP_OPACITY = 0.1;
	const FILL_BOTTOM_OPACITY = 0.01;
	/** Past the top, the line stops a little above the plot rather than run off it. */
	const OVER_TOP_PX = -2;
	/** A level that falls keeps this share of the last frame's, in dB, so a note fades rather
	 *  than flickers out. A level that rises jumps straight there, so each note shows as it hits. */
	const FALL_HOLD = 0.5;
	/** Levels ease toward silence from just under the bottom, so a fade drops smoothly to the edge. */
	const FLOOR_DBFS = BOTTOM_DBFS - 6;

	const levelY = (level: number) => Math.min(height, Math.max(OVER_TOP_PX, (height * (TOP_DBFS - level)) / (TOP_DBFS - BOTTOM_DBFS)));

	/** A point at the middle of each pixel. A new array when the width changes, which gets its own plan. */
	const frequencies = $derived(Float64Array.from({ length: Math.max(1, Math.round(width)) }, (_, pixel) => x.invert(pixel + 0.5)));

	let canvas = $state<HTMLCanvasElement | null>(null);
	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		void theme.current;
		const points = frequencies;
		const levels = new Float32Array(points.length);
		const shown = new Float32Array(points.length).fill(FLOOR_DBFS);
		const style = getComputedStyle(canvas!);
		const color = resolvedColor('var(--text-main)', style);
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		const fill = context.createLinearGradient(0, 0, 0, height);
		fill.addColorStop(0, withOpacity(color, FILL_TOP_OPACITY));
		fill.addColorStop(1, withOpacity(color, FILL_BOTTOM_OPACITY));
		let frame = requestAnimationFrame(function draw() {
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			if (read(points, levels)) {
				ease(shown, levels);
				paint(context, shown, color, fill, font);
			}
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});

	/** `color` with its alpha set, for a gradient's stops. */
	function withOpacity(color: string, opacity: number): string {
		const [red, green, blue] = glColor(color).map((channel) => Math.round(channel * 255));
		return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
	}

	function ease(shown: Float32Array, levels: Float32Array) {
		for (let point = 0; point < shown.length; point++) {
			const level = Math.max(FLOOR_DBFS, levels[point]);
			shown[point] = level > shown[point] ? level : shown[point] + (level - shown[point]) * (1 - FALL_HOLD);
		}
	}

	function paint(context: CanvasRenderingContext2D, levels: Float32Array, color: string, fill: CanvasGradient, font: string) {
		const line = new Path2D();
		line.moveTo(0, levelY(levels[0]));
		for (let pixel = 1; pixel < levels.length; pixel++) line.lineTo(pixel + 0.5, levelY(levels[pixel]));
		line.lineTo(width, levelY(levels[levels.length - 1]));
		const shape = new Path2D(line);
		shape.lineTo(width, height);
		shape.lineTo(0, height);
		shape.closePath();
		context.fillStyle = fill;
		context.fill(shape);
		context.strokeStyle = color;
		context.globalAlpha = LINE_OPACITY;
		context.lineWidth = LINE_WIDTH;
		context.lineJoin = 'round';
		context.stroke(line);
		context.font = font;
		context.fillStyle = color;
		context.globalAlpha = CAPTION_OPACITY;
		context.fillText(CAPTION, CAPTION_LEFT, height - CAPTION_ABOVE_BOTTOM);
		context.globalAlpha = 1;
	}
</script>

<canvas bind:this={canvas} width={Math.round(width * pixelRatio)} height={Math.round(height * pixelRatio)}></canvas>

<style>
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
</style>
