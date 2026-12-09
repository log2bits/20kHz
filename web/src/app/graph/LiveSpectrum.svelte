<script lang="ts">
	// What's heard after the EQ, drawn every frame under the graph's lines as a faint filled
	// shape in the bottom part of the plot, so it stays clear of most filters. It shares the
	// graph's frequencies, but its levels are on a scale of their own, since music swings far
	// wider than the few dB a headphone's curve does. It has a point per device pixel, smoothed
	// only a little, so it moves with the beat but doesn't flicker. Its fill glows hotter the
	// louder it gets: the accent color low down, turning toward the text color near the top.
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { oklabMix, type Rgb } from '../../lib/oklab';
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
	/** The fill's heat by level: how far the accent turns toward the text color, and how opaque
	 *  it is. Music peaks around -30 dBFS in a sixth of an octave, so that's fully white. */
	const HEAT_STOPS = [
		{ dbfs: TOP_DBFS, hot: 1, opacity: 0.95 },
		{ dbfs: -30, hot: 1, opacity: 0.9 },
		{ dbfs: -60, hot: 0, opacity: 0.6 },
		{ dbfs: -90, hot: 0, opacity: 0.12 },
		{ dbfs: TOP_DBFS - RANGE_DB, hot: 0, opacity: 0 },
	];
	/** The canvas blends gradient stops in sRGB, so the heat is mixed in OKLab at this many stops,
	 *  close enough that the sRGB blend between them doesn't show. */
	const HEAT_GRADIENT_STOPS = 48;
	/** The line, this far from the accent toward the text color. */
	const LINE_HOT = 0.85;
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
		const levels = new Float32Array(points.length);
		const shown = new Float32Array(points.length).fill(FLOOR_DBFS);
		const smoothed = new Float32Array(points.length);
		const kernel = gaussian(SMOOTH_PIXELS * pixelRatio);
		const style = getComputedStyle(canvas!);
		const accent = glColor(resolvedColor('var(--accent)', style));
		const text = glColor(resolvedColor('var(--text-main)', style));
		const heat = heatGradient(accent, text);
		const lineColor = css(oklabMix(accent, text, LINE_HOT), 1);
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		let lastFrameAt = performance.now();
		let frame = requestAnimationFrame(function draw(now) {
			const frameSeconds = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
			lastFrameAt = now;
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			if (read(points, levels)) {
				average(shown, levels, points, frameSeconds);
				paint(context, smoothAcross(shown, kernel, smoothed), heat, lineColor, font);
			}
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});

	function css(color: Rgb, opacity: number): string {
		const [red, green, blue] = color.map((channel) => Math.round(channel * 255));
		return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
	}

	/** The fill's stops from the top of the area down, the heat stops' colors mixed in OKLab. */
	function heatGradient(accent: Rgb, text: Rgb): { at: number; color: string }[] {
		return Array.from({ length: HEAT_GRADIENT_STOPS }, (_, index) => {
			const at = index / (HEAT_GRADIENT_STOPS - 1);
			const dbfs = TOP_DBFS - at * RANGE_DB;
			const below = HEAT_STOPS.findIndex((stop) => stop.dbfs < dbfs);
			const upper = HEAT_STOPS[below === -1 ? HEAT_STOPS.length - 1 : Math.max(0, below - 1)];
			const lower = below === -1 ? upper : HEAT_STOPS[below];
			const toward = lower === upper ? 0 : (upper.dbfs - dbfs) / (upper.dbfs - lower.dbfs);
			const hot = upper.hot + (lower.hot - upper.hot) * toward;
			const opacity = upper.opacity + (lower.opacity - upper.opacity) * toward;
			return { at, color: css(oklabMix(accent, text, hot), opacity) };
		});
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

	function paint(context: CanvasRenderingContext2D, levels: Float32Array, heat: { at: number; color: string }[], lineColor: string, font: string) {
		const step = 1 / pixelRatio;
		const areaTop = height * (1 - HEIGHT_SHARE);
		const levelY = (level: number) => Math.min(height, Math.max(areaTop, areaTop + ((height - areaTop) * (TOP_DBFS - level)) / RANGE_DB));
		const line = new Path2D();
		line.moveTo(0, levelY(levels[0]));
		for (let point = 1; point < levels.length; point++) line.lineTo((point + 0.5) * step, levelY(levels[point]));
		line.lineTo(width, levelY(levels[levels.length - 1]));
		const shape = new Path2D(line);
		shape.lineTo(width, height);
		shape.lineTo(0, height);
		shape.closePath();
		const fill = context.createLinearGradient(0, areaTop, 0, height);
		for (const { at, color } of heat) fill.addColorStop(at, color);
		context.fillStyle = fill;
		context.fill(shape);
		context.strokeStyle = lineColor;
		context.lineWidth = LINE_WIDTH;
		context.lineJoin = 'round';
		context.stroke(line);
		context.font = font;
		context.fillStyle = lineColor;
		context.globalAlpha = CAPTION_OPACITY;
		context.fillText(`Spectrum, ${TOP_DBFS} to ${TOP_DBFS - RANGE_DB} dBFS`, CAPTION_LEFT, height - CAPTION_ABOVE_BOTTOM);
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
