<script lang="ts" module>
	export interface LiveSpectrumFeed {
		read: (frequencies: Float64Array, levels: Float32Array) => boolean;
		/** Paused, the last frame stays up to look at. */
		paused: boolean;
		/** How long the analyser's window is. After a pause it's full of silence until this
		 *  much sound has come in. */
		windowSeconds: number;
		/** Goes up whenever the EQ changes. */
		eqChanges: () => number;
		/** What the EQ does at each frequency, in dB. */
		eqResponse: (frequencies: Float64Array, out: Float32Array) => void;
	}
</script>

<script lang="ts">
	// What's heard after the EQ, drawn every frame under the graph's lines as a faint filled
	// shape in the bottom part of the plot, so it stays clear of most filters. It shares the
	// graph's frequencies, but its levels are on a scale of their own, since music swings far
	// wider than the few dB a headphone's curve does. It has a point per device pixel, smoothed
	// only a little, so it moves with the beat but doesn't flicker. Paused, the last frame stays,
	// and moving the EQ reshapes it: the EQ it was heard through comes off and the new one goes on.
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		paused,
		windowSeconds,
		eqChanges,
		eqResponse,
		x,
		width,
		height,
	}: {
		read: LiveSpectrumFeed['read'];
		paused: boolean;
		windowSeconds: number;
		eqChanges: LiveSpectrumFeed['eqChanges'];
		eqResponse: LiveSpectrumFeed['eqResponse'];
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
	/** A little thinner than the graph's curves, so the spectrum stays in the background. */
	const LINE_WIDTH = 1.8;
	/** The background shows this far each side of the line, cutting it out of what's behind,
	 *  like the graph's curves. */
	const CUTOUT_PX = 1.5;
	const FILL_TOP_OPACITY = 0.6;
	const CAPTION_LEFT = 44;
	const CAPTION_ABOVE_BOTTOM = 26;
	const CAPTION_OPACITY = 0.6;
	const CAPTION_SIZE = 11;
	/** Levels ease toward silence from far under the bottom, so a fade drops smoothly to the edge. */
	const FLOOR_DBFS = -140;
	/** A level above this anywhere means sound has reached the analyser. */
	const SOUND_DBFS = -120;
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
		/** While paused: the held frame without the EQ it was heard through, and the EQ now. */
		const dry = new Float32Array(points.length);
		const eqNow = new Float32Array(points.length);
		let heldEq: number | null = null;
		const kernel = gaussian(SMOOTH_PIXELS * pixelRatio);
		const style = getComputedStyle(canvas!);
		const color = resolvedColor('var(--accent)', style);
		const background = resolvedColor('var(--surface-0)', style);
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		let lastFrameAt = performance.now();
		let hasLevels = false;
		let heldFrame = false;
		/** Waiting for the analyser's window to fill with sound, at the start and after a pause. */
		let filling = true;
		let soundSince: number | null = null;
		let frame = requestAnimationFrame(function draw(now) {
			const frameSeconds = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
			lastFrameAt = now;
			frame = requestAnimationFrame(draw);
			if (paused) {
				filling = true;
				soundSince = null;
				// The last frame drawn stays, drawn again only if the canvas was cleared or the EQ moved.
				if (!hasLevels) return;
				if (heldEq === null) {
					eqResponse(points, eqNow);
					for (let point = 0; point < points.length; point++) dry[point] = shown[point] - eqNow[point];
					heldEq = eqChanges();
				} else if (heldEq !== eqChanges()) {
					heldEq = eqChanges();
					eqResponse(points, eqNow);
					for (let point = 0; point < points.length; point++) shown[point] = Math.max(FLOOR_DBFS, dry[point] + eqNow[point]);
					heldFrame = false;
				}
				if (!heldFrame) repaint();
				heldFrame = true;
				return;
			}
			heldEq = null;
			if (!read(points, levels)) return;
			if (filling) {
				if (soundSince === null && loudest(levels) < SOUND_DBFS) return;
				soundSince ??= now;
				if (now - soundSince < windowSeconds * 1000) return;
				filling = false;
			}
			average(shown, levels, points, frameSeconds);
			hasLevels = true;
			heldFrame = false;
			repaint();
		});
		function repaint() {
			context!.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context!.clearRect(0, 0, width, height);
			paint(context!, smoothAcross(shown, kernel, smoothed), color, background, font);
		}
		return () => cancelAnimationFrame(frame);
	});

	/** `color` with its alpha set, for a gradient's stops. */
	function withOpacity(color: string, opacity: number): string {
		const [red, green, blue] = glColor(color).map((channel) => Math.round(channel * 255));
		return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
	}

	function loudest(levels: Float32Array): number {
		let most = -Infinity;
		for (const level of levels) if (level > most) most = level;
		return most;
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

	function paint(context: CanvasRenderingContext2D, levels: Float32Array, color: string, background: string, font: string) {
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
		fill.addColorStop(0, withOpacity(color, FILL_TOP_OPACITY));
		fill.addColorStop(1, withOpacity(color, 0));
		context.fillStyle = fill;
		context.fill(shape);
		context.lineJoin = 'round';
		context.strokeStyle = background;
		context.lineWidth = LINE_WIDTH + 2 * CUTOUT_PX;
		context.stroke(line);
		context.strokeStyle = color;
		context.lineWidth = LINE_WIDTH;
		context.stroke(line);
		context.font = font;
		context.fillStyle = color;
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
