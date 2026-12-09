<script lang="ts">
	// What's heard after the EQ, drawn every frame under the graph's lines as a faint filled
	// shape in the bottom part of the plot, so it stays clear of most filters. It shares the
	// graph's frequencies, but its levels are on a scale of their own, since music swings far
	// wider than the few dB a headphone's curve does. Every setting comes from the spectrum
	// tuning, read each frame, so the tuning panel changes it live.
	import { glColor, resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import { spectrumTuning, type SpectrumSettings } from '../../lib/audio/spectrumTuning.svelte';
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

	const STARTING_TOP_DBFS = -20;
	const CAPTION_LEFT = 44;
	const CAPTION_ABOVE_BOTTOM = 26;
	const CAPTION_OPACITY = 0.6;
	const CAPTION_SIZE = 11;
	/** Levels ease toward silence from far under any bottom, so a fade drops smoothly to the edge. */
	const FLOOR_DBFS = -140;
	const TILT_PIVOT_HZ = 1000;
	/** A long gap between frames, like a hidden tab, counts as this long, so levels don't jump. */
	const MAX_FRAME_SECONDS = 0.1;
	/** The smoothing kernel reaches this many standard deviations each way. */
	const KERNEL_SIGMAS = 3;

	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
	const pointsPerPixel = $derived(spectrumTuning.settings.devicePixels ? pixelRatio : 1);
	/** A point at the middle of each pixel. A new array when the width changes, which gets its own plan. */
	const frequencies = $derived(Float64Array.from({ length: Math.max(1, Math.round(width * pointsPerPixel)) }, (_, point) => x.invert((point + 0.5) / pointsPerPixel)));

	let canvas = $state<HTMLCanvasElement | null>(null);
	let topDbfs = STARTING_TOP_DBFS;

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		void theme.current;
		const points = frequencies;
		const step = 1 / pointsPerPixel;
		const levels = new Float32Array(points.length);
		const shown = new Float32Array(points.length).fill(FLOOR_DBFS);
		const widened = new Float32Array(points.length);
		const filled = new Float32Array(points.length);
		const smoothed = new Float32Array(points.length);
		const tilts = Float32Array.from(points, (frequency) => Math.log2(frequency / TILT_PIVOT_HZ));
		const style = getComputedStyle(canvas!);
		const colors = { main: resolvedColor('var(--text-main)', style), accent: resolvedColor('var(--accent)', style) };
		const font = `${CAPTION_SIZE}px ${style.fontFamily}`;
		let lastFrameAt = performance.now();
		let frame = requestAnimationFrame(function draw(now) {
			const tuning = spectrumTuning.settings;
			const frameSeconds = Math.min(MAX_FRAME_SECONDS, (now - lastFrameAt) / 1000);
			lastFrameAt = now;
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			if (read(points, levels)) {
				for (let point = 0; point < levels.length; point++) levels[point] += tuning.tiltDbPerOctave * tilts[point];
				ease(shown, levels, tuning, points, frameSeconds);
				const reach = Math.round(tuning.dipFillPixels * pointsPerPixel);
				const closed = reach > 0 ? fillDips(shown, reach, widened, filled) : shown;
				const sigma = tuning.smoothPixels * pointsPerPixel;
				const drawn = sigma > 0 ? smoothAcross(closed, sigma, smoothed) : closed;
				followPeak(drawn, tuning);
				paint(context, drawn, step, tuning, tuning.accentColor ? colors.accent : colors.main, font);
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

	/** Moves each shown level toward its new one, keeping a share of the last frame's. With time
	 *  cycles set, a point also averages over that many of its own cycles, so the bass, whose
	 *  cycles are long and whose levels wobble most, settles more than the treble. */
	function ease(shown: Float32Array, levels: Float32Array, tuning: SpectrumSettings, frequencies: Float64Array, frameSeconds: number) {
		for (let point = 0; point < shown.length; point++) {
			const level = Math.max(FLOOR_DBFS, levels[point]);
			const cycleHold = tuning.timeCycles > 0 ? Math.exp((-frameSeconds * frequencies[point]) / tuning.timeCycles) : 0;
			const hold = Math.max(cycleHold, level > shown[point] ? tuning.riseHold : tuning.fallHold);
			shown[point] += (level - shown[point]) * (1 - hold);
		}
	}


	/** A morphological closing: each point takes the highest level within `reach`, then the
	 *  lowest of those within `reach`. A dip up to twice `reach` wide fills in to the lower of
	 *  its two sides, and every peak comes back out exactly as it was. */
	function fillDips(levels: Float32Array, reach: number, widened: Float32Array, out: Float32Array): Float32Array {
		const last = levels.length - 1;
		for (let point = 0; point <= last; point++) {
			let highest = -Infinity;
			for (let neighbor = Math.max(0, point - reach); neighbor <= Math.min(last, point + reach); neighbor++) highest = Math.max(highest, levels[neighbor]);
			widened[point] = highest;
		}
		for (let point = 0; point <= last; point++) {
			let lowest = Infinity;
			for (let neighbor = Math.max(0, point - reach); neighbor <= Math.min(last, point + reach); neighbor++) lowest = Math.min(lowest, widened[neighbor]);
			out[point] = lowest;
		}
		return out;
	}

	/** A Gaussian across neighboring points, in dB, with `sigma` in points. */
	function smoothAcross(levels: Float32Array, sigma: number, out: Float32Array): Float32Array {
		const reach = Math.ceil(KERNEL_SIGMAS * sigma);
		const kernel = Float32Array.from({ length: 2 * reach + 1 }, (_, index) => Math.exp(-0.5 * ((index - reach) / sigma) ** 2));
		const last = levels.length - 1;
		for (let point = 0; point <= last; point++) {
			let sum = 0;
			let weight = 0;
			for (let offset = -reach; offset <= reach; offset++) {
				const neighbor = point + offset;
				if (neighbor < 0 || neighbor > last) continue;
				sum += kernel[offset + reach] * levels[neighbor];
				weight += kernel[offset + reach];
			}
			out[point] = sum / weight;
		}
		return out;
	}

	function followPeak(levels: Float32Array, tuning: SpectrumSettings) {
		if (!tuning.followPeak) {
			topDbfs = tuning.fixedTopDbfs;
			return;
		}
		let peak = -Infinity;
		for (const level of levels) peak = Math.max(peak, level);
		if (Number.isFinite(peak)) topDbfs = Math.max(peak + tuning.headroomDb, topDbfs - tuning.topFallDb);
	}

	function paint(context: CanvasRenderingContext2D, levels: Float32Array, step: number, tuning: SpectrumSettings, color: string, font: string) {
		const areaTop = height * (1 - tuning.heightShare);
		const levelY = (level: number) => Math.min(height, Math.max(areaTop, areaTop + ((height - areaTop) * (topDbfs - level)) / tuning.rangeDb));
		const line = new Path2D();
		line.moveTo(0, levelY(levels[0]));
		for (let point = 1; point < levels.length; point++) line.lineTo((point + 0.5) * step, levelY(levels[point]));
		line.lineTo(width, levelY(levels[levels.length - 1]));
		const shape = new Path2D(line);
		shape.lineTo(width, height);
		shape.lineTo(0, height);
		shape.closePath();
		const fill = context.createLinearGradient(0, areaTop, 0, height);
		fill.addColorStop(0, withOpacity(color, tuning.fillTopOpacity));
		fill.addColorStop(1, withOpacity(color, tuning.fillBottomOpacity));
		context.fillStyle = fill;
		context.fill(shape);
		context.strokeStyle = color;
		context.globalAlpha = tuning.lineOpacity;
		context.lineWidth = tuning.lineWidth;
		context.lineJoin = 'round';
		if (tuning.lineWidth > 0) context.stroke(line);
		context.font = font;
		context.fillStyle = color;
		context.globalAlpha = CAPTION_OPACITY;
		const caption = tuning.followPeak ? `Spectrum, ${tuning.rangeDb} dB under its peak` : `Spectrum, ${tuning.fixedTopDbfs} to ${tuning.fixedTopDbfs - tuning.rangeDb} dBFS`;
		context.fillText(caption, CAPTION_LEFT, height - CAPTION_ABOVE_BOTTOM);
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
