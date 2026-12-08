<script lang="ts">
	// What the EQ does to what's playing, in a short lane under the graph so it never covers the
	// filters. The quiet line is the sound as recorded, measured before the EQ. The blue line is
	// what's heard after it, level matching included. Between them, boosts fill blue and cuts
	// fill red. It shares the graph's frequencies, with a point for every pixel.
	import { resolvedColor } from '../../lib/canvasColor';
	import { theme } from '../../lib/theme.svelte';
	import type { ScaleLogarithmic } from 'd3-scale';

	let {
		read,
		x,
		width,
		height,
	}: {
		read: (frequencies: Float64Array, heard: Float32Array, recorded: Float32Array) => boolean;
		x: ScaleLogarithmic<number, number>;
		width: number;
		height: number;
	} = $props();

	/** The lane shows this many dB under its top, which follows the music's recent peak, so the
	 *  EQ's few dB stay visible in quiet songs and loud ones alike. */
	const RANGE_DB = 54;
	const HEADROOM_DB = 3;
	const STARTING_TOP_DBFS = -20;
	/** How fast the top settles back down after a loud part, in dB per frame. */
	const TOP_FALL_DB = 0.03;
	const RECORDED_WIDTH = 1;
	const HEARD_WIDTH = 1.25;
	const GAP_OPACITY = 0.55;
	/** Smaller gaps than this are noise between the two analysers, not the EQ. */
	const LEAST_GAP_DB = 0.5;
	/** A level that falls keeps this share of the last frame's, in dB, so a note fades rather
	 *  than flickers out. A level that rises jumps straight there, so each note shows as it hits. */
	const FALL_HOLD = 0.5;
	/** Levels ease toward silence from far under any bottom, so a fade drops smoothly to the edge. */
	const FLOOR_DBFS = -140;

	let topDbfs = STARTING_TOP_DBFS;
	const levelY = (level: number) => Math.min(height, Math.max(0, (height * (topDbfs - level)) / RANGE_DB));

	/** A point at the middle of each pixel. A new array when the width changes, which gets its own plan. */
	const frequencies = $derived(Float64Array.from({ length: Math.max(1, Math.round(width)) }, (_, pixel) => x.invert(pixel + 0.5)));

	let canvas = $state<HTMLCanvasElement | null>(null);
	let playing = $state(false);
	const pixelRatio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;

	$effect(() => {
		const context = canvas?.getContext('2d');
		if (!context) return;
		void theme.current;
		const points = frequencies;
		const heard = new Float32Array(points.length);
		const recorded = new Float32Array(points.length);
		const shownHeard = new Float32Array(points.length).fill(FLOOR_DBFS);
		const shownRecorded = new Float32Array(points.length).fill(FLOOR_DBFS);
		const style = getComputedStyle(canvas!);
		const colors = { recorded: resolvedColor('var(--text-quiet)', style), heard: resolvedColor('var(--accent)', style), cut: resolvedColor('var(--cut)', style) };
		let frame = requestAnimationFrame(function draw() {
			context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
			context.clearRect(0, 0, width, height);
			playing = read(points, heard, recorded);
			if (playing) {
				ease(shownHeard, heard);
				ease(shownRecorded, recorded);
				followPeak(shownHeard, shownRecorded);
				paint(context, shownHeard, shownRecorded, colors);
			}
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});

	function ease(shown: Float32Array, levels: Float32Array) {
		for (let point = 0; point < shown.length; point++) {
			const level = Math.max(FLOOR_DBFS, levels[point]);
			shown[point] = level > shown[point] ? level : shown[point] + (level - shown[point]) * (1 - FALL_HOLD);
		}
	}

	function followPeak(heard: Float32Array, recorded: Float32Array) {
		let peak = -Infinity;
		for (let point = 0; point < heard.length; point++) peak = Math.max(peak, heard[point], recorded[point]);
		if (Number.isFinite(peak)) topDbfs = Math.max(peak + HEADROOM_DB, topDbfs - TOP_FALL_DB);
	}

	function line(levels: Float32Array): Path2D {
		const path = new Path2D();
		path.moveTo(0, levelY(levels[0]));
		for (let pixel = 1; pixel < levels.length; pixel++) path.lineTo(pixel + 0.5, levelY(levels[pixel]));
		return path;
	}

	function paint(context: CanvasRenderingContext2D, heard: Float32Array, recorded: Float32Array, colors: { recorded: string; heard: string; cut: string }) {
		context.globalAlpha = GAP_OPACITY;
		for (let pixel = 0; pixel < heard.length; pixel++) {
			const gap = heard[pixel] - recorded[pixel];
			if (Math.abs(gap) < LEAST_GAP_DB) continue;
			const top = levelY(Math.max(heard[pixel], recorded[pixel]));
			context.fillStyle = gap > 0 ? colors.heard : colors.cut;
			context.fillRect(pixel, top, 1, levelY(Math.min(heard[pixel], recorded[pixel])) - top);
		}
		context.globalAlpha = 1;
		context.lineJoin = 'round';
		context.strokeStyle = colors.recorded;
		context.lineWidth = RECORDED_WIDTH;
		context.stroke(line(recorded));
		context.strokeStyle = colors.heard;
		context.lineWidth = HEARD_WIDTH;
		context.stroke(line(heard));
	}
</script>

<div class="lane" style:height="{height}px" data-tooltip="What the EQ does to what's playing, over the {RANGE_DB} dB under its loudest part. Boosts fill blue and cuts fill red. Level matching is included.">
	<canvas bind:this={canvas} width={Math.round(width * pixelRatio)} height={Math.round(height * pixelRatio)}></canvas>
	<div class="key">
		{#if playing}
			<span class="recorded">As recorded</span>
			<span class="heard">Heard</span>
		{:else}
			<span class="recorded">Play something to see what the EQ does to it</span>
		{/if}
	</div>
</div>

<style>
	.lane {
		position: relative;
		border-radius: var(--radius-control);
		background: var(--surface-1);
	}
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.key {
		position: absolute;
		top: 3px;
		left: 8px;
		display: flex;
		gap: 10px;
		font-size: var(--size-small);
		pointer-events: none;
	}
	.recorded {
		color: var(--text-quiet);
	}
	.heard {
		color: var(--accent);
	}
</style>
