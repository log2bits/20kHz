<script lang="ts">
	// What's heard after the EQ, drawn every frame under the graph's lines as a faint filled
	// shape in the bottom part of the plot, so it stays clear of most filters. It shares the
	// graph's frequencies, but its levels are on a scale of their own, since music swings far
	// wider than the few dB a headphone's curve does. It has a point per device pixel, smoothed
	// only a little, so it moves with the beat but doesn't flicker. The left and right channels
	// draw over each other in two colors that add where they overlap, so a centered sound shows
	// in their mix and a sound off to one side in that side's color.
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		x,
		width,
		height,
	}: {
		read: (frequencies: Float64Array, left: Float32Array, right: Float32Array) => boolean;
		x: ScaleLogarithmic<number, number>;
		width: number;
		height: number;
	} = $props();

	/** The plot's bottom share the spectrum fills. */
	const HEIGHT_SHARE = 0.33;
	/** The scale runs from full scale down this far, which takes in a quiet song's treble. */
	const TOP_DBFS = 0;
	const RANGE_DB = 110;
	/** Each point averages over this many of its own cycles, so the bass, whose cycles are long
	 *  and whose levels wobble most, settles more than the treble, which carries the beat. */
	const AVERAGE_CYCLES = 2;
	/** A Gaussian across this many pixels, as a standard deviation, which rounds off the narrow
	 *  dips between bins. */
	const SMOOTH_PIXELS = 2;
	/** The smoothing kernel reaches this many standard deviations each way. */
	const KERNEL_SIGMAS = 3;
	const LINE_WIDTH = 1;
	const FILL_TOP_OPACITY = 0.6;
	const CHANNELS = [
		{ name: 'left', color: 'var(--spectrum-left)' },
		{ name: 'right', color: 'var(--spectrum-right)' },
	];
	const CAPTION_LEFT = 44;
	const CAPTION_ABOVE_BOTTOM = 26;
	const CAPTION_OPACITY = 0.6;
	const CAPTION_SIZE = 11;
	/** Levels ease toward silence from far under the bottom, so a fade drops smoothly to the edge. */
	const FLOOR_DBFS = -140;
	/** A long gap between frames, like a hidden tab, counts as this long, so levels don't jump. */
	const MAX_FRAME_SECONDS = 0.1;

	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
	/** A point at the middle of each device pixel. A new array when the width changes, which gets its own plan. */
	const frequencies = $derived(Float64Array.from({ length: Math.max(1, Math.round(width * pixelRatio)) }, (_, point) => x.invert((point + 0.5) / pixelRatio)));

	let canvas = $state<HTMLCanvasElement | null>(null);

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		void theme.current;
		const points = frequencies;
		const style = getComputedStyle(canvas!);
		const channels = CHANNELS.map(({ name, color }) => ({
			name,
			levels: new Float32Array(points.length),
			shown: new Float32Array(points.length).fill(FLOOR_DBFS),
			smoothed: new Float32Array(points.length),
			color: resolvedColor(color, style),
		}));
		const [left, right] = channels;
		const kernel = gaussian(SMOOTH_PIXELS * pixelRatio);
		// Light adds toward white on a dark page. On a light page, ink darkens where it overlaps.
		const blend: GlobalCompositeOperation = theme.current === 'dark' ? 'lighter' : 'multiply';
		const captionColor = resolvedColor('var(--text-quiet)', style);
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		let lastFrameAt = performance.now();
		let frame = requestAnimationFrame(function draw(now) {
			const frameSeconds = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
			lastFrameAt = now;
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			if (read(points, left.levels, right.levels)) {
				const lines = channels.map((channel) => {
					average(channel.shown, channel.levels, points, frameSeconds);
					return { line: linePath(smoothAcross(channel.shown, kernel, channel.smoothed)), color: channel.color };
				});
				context.globalCompositeOperation = blend;
				for (const { line, color } of lines) fill(context, line, color);
				for (const { line, color } of lines) stroke(context, line, color);
				context.globalCompositeOperation = 'source-over';
				caption(context, [{ text: `Spectrum, ${TOP_DBFS} to ${TOP_DBFS - RANGE_DB} dBFS, `, color: captionColor }, { text: `${left.name} and `, color: left.color }, { text: right.name, color: right.color }], font);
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

	/** Moves each shown level toward its new one, keeping more of the last frame's the longer
	 *  that point's cycle is. */
	function average(shown: Float32Array, levels: Float32Array, frequencies: Float64Array, frameSeconds: number) {
		for (let point = 0; point < shown.length; point++) {
			const level = Math.max(FLOOR_DBFS, levels[point]);
			const hold = Math.exp((-frameSeconds * frequencies[point]) / AVERAGE_CYCLES);
			shown[point] += (level - shown[point]) * (1 - hold);
		}
	}

	/** A Gaussian kernel with `sigma` in points. */
	function gaussian(sigma: number): Float32Array {
		const reach = Math.ceil(KERNEL_SIGMAS * sigma);
		return Float32Array.from({ length: 2 * reach + 1 }, (_, index) => Math.exp(-0.5 * ((index - reach) / sigma) ** 2));
	}

	/** Smooths across neighboring points, in dB. */
	function smoothAcross(levels: Float32Array, kernel: Float32Array, out: Float32Array): Float32Array {
		const reach = (kernel.length - 1) / 2;
		const last = levels.length - 1;
		for (let point = 0; point <= last; point++) {
			let sum = 0;
			let weight = 0;
			for (let neighbor = Math.max(0, point - reach); neighbor <= Math.min(last, point + reach); neighbor++) {
				sum += kernel[neighbor - point + reach] * levels[neighbor];
				weight += kernel[neighbor - point + reach];
			}
			out[point] = sum / weight;
		}
		return out;
	}

	function areaTop(): number {
		return height * (1 - HEIGHT_SHARE);
	}

	function linePath(levels: Float32Array): Path2D {
		const step = 1 / pixelRatio;
		const top = areaTop();
		const levelY = (level: number) => Math.min(height, Math.max(top, top + ((height - top) * (TOP_DBFS - level)) / RANGE_DB));
		const line = new Path2D();
		line.moveTo(0, levelY(levels[0]));
		for (let point = 1; point < levels.length; point++) line.lineTo((point + 0.5) * step, levelY(levels[point]));
		line.lineTo(width, levelY(levels[levels.length - 1]));
		return line;
	}

	/** The area under `line`, fading out toward the bottom. */
	function fill(context: CanvasRenderingContext2D, line: Path2D, color: string) {
		const shape = new Path2D(line);
		shape.lineTo(width, height);
		shape.lineTo(0, height);
		shape.closePath();
		const gradient = context.createLinearGradient(0, areaTop(), 0, height);
		gradient.addColorStop(0, withOpacity(color, FILL_TOP_OPACITY));
		gradient.addColorStop(1, withOpacity(color, 0));
		context.fillStyle = gradient;
		context.fill(shape);
	}

	function stroke(context: CanvasRenderingContext2D, line: Path2D, color: string) {
		context.strokeStyle = color;
		context.lineWidth = LINE_WIDTH;
		context.lineJoin = 'round';
		context.stroke(line);
	}

	/** Writes `parts` one after another, each in its own color, so each channel's name is in its color. */
	function caption(context: CanvasRenderingContext2D, parts: { text: string; color: string }[], font: string) {
		context.font = font;
		context.globalAlpha = CAPTION_OPACITY;
		let x = CAPTION_LEFT;
		for (const { text, color } of parts) {
			context.fillStyle = color;
			context.fillText(text, x, height - CAPTION_ABOVE_BOTTOM);
			x += context.measureText(text).width;
		}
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
