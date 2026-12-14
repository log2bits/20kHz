// Draws the graph's curves and bands with WebGL 2. Everything comes in CSS pixels from the
// plot's top left, except a line's levels, which stay in dB and the GPU places on the scale.
// So when the scale moves, no line has to be sent again. The scene comes in layers, each its
// bands then its lines in order, so later ones sit on top. A run of stacked lines is drawn together, the most solid one winning
// where they overlap, then laid over the plot. Each line's segments stay on the GPU while its points
// are the same arrays, so a fade only changes a few numbers per line.

import { FILL_SHADERS, LAYER_SHADERS, LINE_SHADERS, MOST_GRID_LINES } from './plotShaders';
import { compiled, type Program } from './program';

/** Red, green and blue, 0 to 1. */
export type Rgb = [number, number, number];

/** Points that aren't finite leave a gap in every kind of shape. */
export interface PlotLine {
	xs: number[];
	/** In dB, placed on the scene's level scale. */
	levels: number[];
	color: Rgb;
	opacity: number;
	width: number;
	/** How dashed, from 0 for solid to 1. Between, the gaps are partway open. */
	dash: number;
	/** Drawn with the stacked lines next to it, laid over the plot together as one layer, no
	 *  brighter where they overlap. */
	stacked: boolean;
}
export interface PlotBand {
	xs: number[];
	uppers: number[];
	lowers: number[];
	color: Rgb;
	opacity: number;
	/** The plot's grid drawn over its fill, in CSS pixels, for a band that would hide it. */
	grid?: { xs: number[]; ys: number[]; color: Rgb };
	/** Fades the fill with distance from y `zero`, in CSS pixels: clear there and solid `reach`
	 *  pixels away, either side. */
	fade?: { zero: number; reach: number };
}
/** Bands, then lines over them. */
export interface PlotLayer {
	bands: PlotBand[];
	lines: PlotLine[];
}
export interface PlotScene {
	/** The plot's size in CSS pixels. */
	width: number;
	height: number;
	/** Drawn in order, each over the one before, so a band can sit over some lines. */
	layers: PlotLayer[];
	levelScale: LevelScale;
}
/** A level's y is (top - level) * pixelsPerDb, with the level held from lowest to highest. */
export interface LevelScale {
	top: number;
	pixelsPerDb: number;
	lowest: number;
	highest: number;
}

/** A line's segments on the GPU, kept while its points stay the same arrays. */
interface Uploaded {
	xs: number[];
	/** The pixels per dB the dashes were measured along the line with. */
	measuredAt: number;
	buffer: WebGLBuffer;
	shape: WebGLVertexArrayObject;
	segmentCount: number;
}

interface Target {
	framebuffer: WebGLFramebuffer;
	texture: WebGLTexture;
	width: number;
	height: number;
}

const DASH_ON_PX = 8;
const DASH_OFF_PX = 5;
/** Edges blur over a pixel, so closing a gap takes this much more. */
const ANTIALIAS_PX = 1;

function mix(from: number, to: number, share: number): number {
	return from + (to - from) * share;
}
/** A segment's start and end as x and level, how far along the line it starts in pixels, and
 *  1 if the next segment carries on from its end. */
const FLOATS_PER_SEGMENT = 6;
const CARRIES_ON = 5;
/** How many segments on each side a segment checks before it covers a pixel. Two, since a
 *  line's points can sit closer together than it is wide. */
const NEIGHBORS = 2;
const FLOATS_PER_POINT = 2;
const BYTES_PER_FLOAT = 4;
const QUAD_CORNERS = 4;
const LINE_CORNERS = new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]);
const LAYER_CORNERS = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);

/** Corners for triangle strips, and where each unbroken run starts and how long it is. */
interface Strips {
	data: Float32Array;
	runs: { first: number; count: number }[];
}

export class PlotRenderer {
	private readonly fill: Program;
	private readonly line: Program;
	private readonly layer: Program;
	private readonly stripBuffer: WebGLBuffer;
	private readonly cornerBuffer: WebGLBuffer;
	/** By each line's levels. Lines that leave the scene give their buffers back after the frame. */
	private uploaded = new Map<number[], Uploaded>();
	private readonly fillShape: WebGLVertexArrayObject;
	private readonly layerShape: WebGLVertexArrayObject;
	/** Where a run of stacked lines is drawn before it's laid over the plot. */
	private stackTarget: Target | null = null;

	/** Null when the browser has no WebGL 2. */
	static on(canvas: HTMLCanvasElement): PlotRenderer | null {
		// Kept after drawing, so saving the graph as an image can read it back.
		const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
		return gl ? new PlotRenderer(gl) : null;
	}

	private constructor(private readonly gl: WebGL2RenderingContext) {
		this.fill = compiled(gl, FILL_SHADERS);
		this.line = compiled(gl, LINE_SHADERS);
		this.layer = compiled(gl, LAYER_SHADERS);
		this.stripBuffer = gl.createBuffer();

		this.fillShape = gl.createVertexArray();
		gl.bindVertexArray(this.fillShape);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.stripBuffer);
		this.pointer(this.fill.attribute('point'), 2, FLOATS_PER_POINT, 0);
		gl.bindVertexArray(null);
		this.cornerBuffer = this.staticBuffer(LINE_CORNERS);

		this.layerShape = gl.createVertexArray();
		gl.bindVertexArray(this.layerShape);
		this.staticBuffer(LAYER_CORNERS);
		this.pointer(this.layer.attribute('corner'), 2, 2, 0);
		gl.bindVertexArray(null);
	}

	draw(scene: PlotScene): void {
		const { gl } = this;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendEquation(gl.FUNC_ADD);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const allLines = scene.layers.flatMap((layer) => layer.lines);
		const stillDrawn = new Map(allLines.map((line) => [line.levels, this.uploadedFor(line, scene.levelScale.pixelsPerDb)]));
		for (const [levels, gone] of this.uploaded) if (!stillDrawn.has(levels)) this.release(gone);
		this.uploaded = stillDrawn;
		for (const layer of scene.layers) {
			for (const band of layer.bands) this.drawBand(scene, band);
			this.drawLines(scene, layer.lines);
		}
	}

	private drawLines(scene: PlotScene, lines: PlotLine[]): void {
		for (let index = 0; index < lines.length; ) {
			if (!lines[index].stacked) {
				this.drawLine(scene, lines[index++]);
				continue;
			}
			const stack: PlotLine[] = [];
			while (index < lines.length && lines[index].stacked) stack.push(lines[index++]);
			this.drawStack(scene, stack);
		}
	}

	private drawStack(scene: PlotScene, stack: PlotLine[]): void {
		const { gl } = this;
		this.stackTarget = this.targetSized(this.stackTarget, gl.drawingBufferWidth, gl.drawingBufferHeight);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.stackTarget.framebuffer);
		gl.clear(gl.COLOR_BUFFER_BIT);
		// Each pixel keeps the most solid line over it, so overlaps don't build up.
		gl.blendEquation(gl.MAX);
		for (const line of stack) this.drawLine(scene, line);
		gl.blendEquation(gl.FUNC_ADD);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.layOver(this.stackTarget);
	}

	private drawBand(scene: PlotScene, band: PlotBand): void {
		const { gl, fill: program } = this;
		const { xs, uppers, lowers } = band;
		const strips = stripsOf(xs.length, FLOATS_PER_POINT, (index) =>
			Number.isFinite(uppers[index]) && Number.isFinite(lowers[index]) ? [xs[index], uppers[index], xs[index], lowers[index]] : null,
		);
		gl.useProgram(program.program);
		gl.uniform2f(program.uniform('size'), scene.width, scene.height);
		gl.uniform4f(program.uniform('color'), ...premultiplied(band.color, band.opacity));
		const grid = band.grid;
		const gridXs = (grid?.xs ?? []).slice(0, MOST_GRID_LINES);
		const gridYs = (grid?.ys ?? []).slice(0, MOST_GRID_LINES);
		gl.uniform4f(program.uniform('gridColor'), ...premultiplied(grid?.color ?? band.color, band.opacity));
		gl.uniform1i(program.uniform('gridXCount'), gridXs.length);
		gl.uniform1i(program.uniform('gridYCount'), gridYs.length);
		if (gridXs.length) gl.uniform1fv(program.uniform('gridXs[0]'), gridXs);
		if (gridYs.length) gl.uniform1fv(program.uniform('gridYs[0]'), gridYs);
		gl.uniform1f(program.uniform('pixelRatio'), gl.drawingBufferWidth / Math.max(1, scene.width));
		gl.uniform1i(program.uniform('fades'), band.fade ? 1 : 0);
		gl.uniform2f(program.uniform('fade'), band.fade?.zero ?? 0, Math.max(1, band.fade?.reach ?? 1));
		this.drawStrips(this.fillShape, strips);
	}

	/** The line's segments on the GPU, uploaded only when its points are new arrays, or when
	 *  it's dashed and the scale has stretched it. Each instance reads its own segment and the
	 *  ones either side, so the buffer is padded with empty segments at both ends. */
	private uploadedFor(line: PlotLine, pixelsPerDb: number): Uploaded {
		const { gl, line: program } = this;
		const kept = this.uploaded.get(line.levels);
		if (kept?.xs === line.xs && (line.dash === 0 || kept.measuredAt === pixelsPerDb)) return kept;
		if (kept) this.release(kept);
		const segments = segmentsOf(line, pixelsPerDb);
		const padded = new Float32Array(segments.length + 2 * NEIGHBORS * FLOATS_PER_SEGMENT);
		padded.set(segments, NEIGHBORS * FLOATS_PER_SEGMENT);
		const shape = gl.createVertexArray();
		gl.bindVertexArray(shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.cornerBuffer);
		this.pointer(program.attribute('corner'), 2, 2, 0);
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, padded, gl.STATIC_DRAW);
		for (let offset = 0; offset <= 2 * NEIGHBORS; offset++) {
			this.pointer(program.attribute(`segment${offset}`), 4, FLOATS_PER_SEGMENT, offset * FLOATS_PER_SEGMENT, 1);
			this.pointer(program.attribute(`extra${offset}`), 2, FLOATS_PER_SEGMENT, offset * FLOATS_PER_SEGMENT + 4, 1);
		}
		gl.bindVertexArray(null);
		return { xs: line.xs, measuredAt: pixelsPerDb, buffer, shape, segmentCount: segments.length / FLOATS_PER_SEGMENT };
	}

	private release(uploaded: Uploaded): void {
		this.gl.deleteBuffer(uploaded.buffer);
		this.gl.deleteVertexArray(uploaded.shape);
	}

	/** Each segment covers only the pixels it's nearest of its neighbors, so the joins aren't
	 *  covered twice and the line can go straight onto the plot or the stack at its opacity. */
	private drawLine(scene: PlotScene, line: PlotLine): void {
		const { gl, line: program } = this;
		const uploaded = this.uploaded.get(line.levels);
		if (!uploaded || uploaded.segmentCount === 0) return;
		const { top, pixelsPerDb, lowest, highest } = scene.levelScale;
		gl.useProgram(program.program);
		gl.uniform2f(program.uniform('size'), scene.width, scene.height);
		gl.uniform4f(program.uniform('levelScale'), top, pixelsPerDb, lowest, highest);
		gl.uniform1f(program.uniform('halfWidth'), line.width / 2);
		gl.uniform4f(program.uniform('color'), ...premultiplied(line.color, line.opacity));
		// Partway dashed, the dashes are longer and the gaps shorter.
		const period = DASH_ON_PX + DASH_OFF_PX;
		gl.uniform1f(program.uniform('dashOn'), mix(period + ANTIALIAS_PX, DASH_ON_PX, line.dash));
		gl.uniform1f(program.uniform('dashPeriod'), line.dash > 0 ? period : 0);
		gl.bindVertexArray(uploaded.shape);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, QUAD_CORNERS, uploaded.segmentCount);
		gl.bindVertexArray(null);
	}

	private layOver(target: Target): void {
		const { gl, layer: program } = this;
		gl.useProgram(program.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, target.texture);
		gl.uniform1i(program.uniform('layer'), 0);
		gl.bindVertexArray(this.layerShape);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, QUAD_CORNERS);
		gl.bindVertexArray(null);
	}
	private drawStrips(shape: WebGLVertexArrayObject, strips: Strips): void {
		const { gl } = this;
		if (strips.runs.length === 0) return;
		gl.bindVertexArray(shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.stripBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, strips.data, gl.STREAM_DRAW);
		for (const run of strips.runs) gl.drawArrays(gl.TRIANGLE_STRIP, run.first, run.count);
		gl.bindVertexArray(null);
	}

	/** The target as it is when it's the drawing's size, or a new one that is. */
	private targetSized(target: Target | null, width: number, height: number): Target {
		const { gl } = this;
		if (target?.width === width && target.height === height) return target;
		if (target) {
			gl.deleteFramebuffer(target.framebuffer);
			gl.deleteTexture(target.texture);
		}
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		const framebuffer = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return { framebuffer, texture, width, height };
	}

	private pointer(location: number, size: number, stride: number, offset: number, divisor = 0): void {
		const { gl } = this;
		if (location < 0) return;
		gl.enableVertexAttribArray(location);
		gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * BYTES_PER_FLOAT, offset * BYTES_PER_FLOAT);
		gl.vertexAttribDivisor(location, divisor);
	}

	private staticBuffer(data: Float32Array): WebGLBuffer {
		const { gl } = this;
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
		return buffer;
	}
}

function premultiplied(color: Rgb, opacity: number): [number, number, number, number] {
	return [color[0] * opacity, color[1] * opacity, color[2] * opacity, opacity];
}

/** Two corners per point, from `cornersAt`, or null to break the strip there. */
function stripsOf(count: number, floatsPerCorner: number, cornersAt: (index: number) => number[] | null): Strips {
	const data = new Float32Array(count * 2 * floatsPerCorner);
	const runs: Strips['runs'] = [];
	let written = 0;
	let runStart = 0;
	const finish = () => {
		const corners = written / floatsPerCorner - runStart;
		// A strip needs two points, four corners, to cover anything.
		if (corners >= 4) runs.push({ first: runStart, count: corners });
		runStart = written / floatsPerCorner;
	};
	for (let index = 0; index < count; index++) {
		const corners = cornersAt(index);
		if (!corners) {
			finish();
			continue;
		}
		data.set(corners, written);
		written += corners.length;
	}
	finish();
	return { data, runs };
}

/** Each segment between two finite points, with how far along the line it starts at this
 *  scale, and whether the next one carries on from it. */
function segmentsOf({ xs, levels }: PlotLine, pixelsPerDb: number): Float32Array {
	const segments = new Float32Array(Math.max(0, xs.length - 1) * FLOATS_PER_SEGMENT);
	let written = 0;
	let distance = 0;
	let lastStart = -1;
	for (let index = 0; index < xs.length - 1; index++) {
		const startX = xs[index];
		const startY = levels[index];
		const endX = xs[index + 1];
		const endY = levels[index + 1];
		if (!(Number.isFinite(startX) && Number.isFinite(startY) && Number.isFinite(endX) && Number.isFinite(endY))) {
			distance = 0;
			continue;
		}
		if (lastStart === index - 1) segments[written - FLOATS_PER_SEGMENT + CARRIES_ON] = 1;
		// Written one by one, since a small array per point adds up over hundreds of lines.
		segments[written] = startX;
		segments[written + 1] = startY;
		segments[written + 2] = endX;
		segments[written + 3] = endY;
		segments[written + 4] = distance;
		written += FLOATS_PER_SEGMENT;
		distance += Math.hypot(endX - startX, (endY - startY) * pixelsPerDb);
		lastStart = index;
	}
	return segments.subarray(0, written);
}
