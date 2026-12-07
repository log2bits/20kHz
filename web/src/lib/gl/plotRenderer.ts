// Draws the graph's curves and bands with WebGL 2. Everything comes in CSS pixels from the
// plot's top left, so the GPU only places and shades it. Bands go first, then lines in order,
// so later lines sit on top. A run of stacked lines adds up where they overlap, so many lines
// in one place show brighter than a few.

import { FILL_SHADERS, LAYER_SHADERS, LINE_SHADERS } from './plotShaders';
import { compiled, type Program } from './program';

/** Red, green and blue, 0 to 1. */
export type Rgb = [number, number, number];

/** Points that aren't finite leave a gap in every kind of shape. */
export interface PlotLine {
	xs: number[];
	ys: number[];
	color: Rgb;
	opacity: number;
	width: number;
	/** How dashed, from 0 for solid to 1. Between, the gaps are partway open. */
	dash: number;
	/** Added to the stacked lines next to it rather than laid over them. */
	stacked: boolean;
}
export interface PlotBand {
	xs: number[];
	uppers: number[];
	lowers: number[];
	color: Rgb;
	opacity: number;
	/** How far it's split into diagonal stripes, from 0 for flat color to 1, where the stripes
	 *  are as wide as the gaps between them. */
	hatch: number;
	/** The stripes' width at full hatching. */
	hatchWidth: number;
}
export interface PlotScene {
	/** The plot's size in CSS pixels. */
	width: number;
	height: number;
	bands: PlotBand[];
	lines: PlotLine[];
	/** How opaque stacked lines get, however many overlap. */
	stackCeiling: number;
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
/** A segment's start and end, then how far along the line it starts. */
const FLOATS_PER_SEGMENT = 5;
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
	private readonly segmentBuffer: WebGLBuffer;
	private readonly fillShape: WebGLVertexArrayObject;
	private readonly lineShape: WebGLVertexArrayObject;
	private readonly layerShape: WebGLVertexArrayObject;
	/** Where a line is drawn alone before it's laid over the plot or added to a stack. */
	private lineTarget: Target | null = null;
	/** Where a run of stacked lines adds up before it's laid over the plot. Half floats, when
	 *  the browser can draw into them, so a dense stack runs past 1 without clipping one color
	 *  before the others and shifting its hue. */
	private stackTarget: Target | null = null;
	private readonly stackPrecise: boolean;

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
		this.stackPrecise = gl.getExtension('EXT_color_buffer_float') !== null;
		this.stripBuffer = gl.createBuffer();
		this.segmentBuffer = gl.createBuffer();

		this.fillShape = gl.createVertexArray();
		gl.bindVertexArray(this.fillShape);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.stripBuffer);
		this.pointer(this.fill.attribute('point'), 2, FLOATS_PER_POINT, 0);

		this.lineShape = gl.createVertexArray();
		gl.bindVertexArray(this.lineShape);
		this.staticBuffer(LINE_CORNERS);
		this.pointer(this.line.attribute('corner'), 2, 2, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.segmentBuffer);
		this.pointer(this.line.attribute('segment'), 4, FLOATS_PER_SEGMENT, 0, 1);
		this.pointer(this.line.attribute('distanceBefore'), 1, FLOATS_PER_SEGMENT, 4, 1);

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
		gl.disable(gl.SCISSOR_TEST);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendEquation(gl.FUNC_ADD);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		for (const band of scene.bands) this.drawBand(scene, band);
		const { lines } = scene;
		for (let index = 0; index < lines.length; ) {
			if (!lines[index].stacked) {
				this.drawLine(scene, lines[index], null);
				index++;
				continue;
			}
			const stack: PlotLine[] = [];
			while (index < lines.length && lines[index].stacked) stack.push(lines[index++]);
			this.drawStack(scene, stack);
		}
	}

	private drawStack(scene: PlotScene, stack: PlotLine[]): void {
		const { gl } = this;
		this.stackTarget = this.targetSized(this.stackTarget, gl.drawingBufferWidth, gl.drawingBufferHeight, this.stackPrecise);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.stackTarget.framebuffer);
		gl.clear(gl.COLOR_BUFFER_BIT);
		for (const line of stack) this.drawLine(scene, line, this.stackTarget);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		this.layOver(this.stackTarget, 1, scene.stackCeiling);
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
		// At full hatching a stripe and the gap after it are the same width. Partway, the stripes
		// are wider, and with no hatching they close up into flat color.
		const period = band.hatchWidth * 2;
		gl.uniform1f(program.uniform('hatchPeriod'), band.hatch > 0 ? period : 0);
		gl.uniform1f(program.uniform('hatchWidth'), mix(period + ANTIALIAS_PX, band.hatchWidth, band.hatch));
		this.drawStrips(this.fillShape, strips);
	}

	private drawSegments(scene: PlotScene, line: PlotLine): void {
		const { gl, line: program } = this;
		const segments = segmentsOf(line);
		if (segments.length === 0) return;
		gl.useProgram(program.program);
		gl.uniform2f(program.uniform('size'), scene.width, scene.height);
		gl.uniform1f(program.uniform('halfWidth'), line.width / 2);
		gl.uniform4f(program.uniform('color'), ...premultiplied(line.color, 1));
		// Partway dashed, the dashes are longer and the gaps shorter.
		const period = DASH_ON_PX + DASH_OFF_PX;
		gl.uniform1f(program.uniform('dashOn'), mix(period + ANTIALIAS_PX, DASH_ON_PX, line.dash));
		gl.uniform1f(program.uniform('dashPeriod'), line.dash > 0 ? period : 0);
		gl.bindVertexArray(this.lineShape);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.segmentBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, segments, gl.STREAM_DRAW);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, QUAD_CORNERS, segments.length / FLOATS_PER_SEGMENT);
		gl.bindVertexArray(null);
	}

	/** Each segment's soft edge overlaps the next one's at the joins, so a line is drawn solid
	 *  on its own first, keeping the most covered at each pixel, then laid over the plot at its
	 *  opacity. Both passes only touch the line's own box. */
	/** Draws a line alone, then lays it over the plot, or adds it to a stack. */
	private drawLine(scene: PlotScene, line: PlotLine, stack: Target | null): void {
		const { gl } = this;
		this.lineTarget = this.targetSized(this.lineTarget, gl.drawingBufferWidth, gl.drawingBufferHeight);
		const box = boxOf(line, scene, gl.drawingBufferWidth / scene.width);
		if (!box) return;
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(box.left, box.bottom, box.width, box.height);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.lineTarget.framebuffer);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.blendEquation(gl.MAX);
		this.drawSegments(scene, line);
		gl.blendEquation(gl.FUNC_ADD);
		gl.bindFramebuffer(gl.FRAMEBUFFER, stack?.framebuffer ?? null);
		if (stack) gl.blendFunc(gl.ONE, gl.ONE);
		this.layOver(this.lineTarget, line.opacity, 1);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.disable(gl.SCISSOR_TEST);
	}

	private layOver(target: Target, opacity: number, ceiling: number): void {
		const { gl } = this;
		gl.useProgram(this.layer.program);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, target.texture);
		gl.uniform1i(this.layer.uniform('layer'), 0);
		gl.uniform1f(this.layer.uniform('opacity'), opacity);
		gl.uniform1f(this.layer.uniform('ceiling'), ceiling);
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
	private targetSized(target: Target | null, width: number, height: number, precise = false): Target {
		const { gl } = this;
		if (target?.width === width && target.height === height) return target;
		if (target) {
			gl.deleteFramebuffer(target.framebuffer);
			gl.deleteTexture(target.texture);
		}
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		if (precise) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
		else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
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

	private staticBuffer(data: Float32Array): void {
		const { gl } = this;
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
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

/** Each segment between two finite points, with how far along the line it starts. */
function segmentsOf({ xs, ys }: PlotLine): Float32Array {
	const segments = new Float32Array(Math.max(0, xs.length - 1) * FLOATS_PER_SEGMENT);
	let written = 0;
	let distance = 0;
	for (let index = 0; index < xs.length - 1; index++) {
		const [startX, startY, endX, endY] = [xs[index], ys[index], xs[index + 1], ys[index + 1]];
		if (![startX, startY, endX, endY].every(Number.isFinite)) {
			distance = 0;
			continue;
		}
		segments.set([startX, startY, endX, endY, distance], written);
		written += FLOATS_PER_SEGMENT;
		distance += Math.hypot(endX - startX, endY - startY);
	}
	return segments.subarray(0, written);
}

/** The line's box in device pixels, from the bottom left as WebGL counts, or null if empty. */
function boxOf(line: PlotLine, scene: PlotScene, pixelRatio: number) {
	let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
	line.xs.forEach((x, index) => {
		const y = line.ys[index];
		if (!Number.isFinite(x) || !Number.isFinite(y)) return;
		[left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
	});
	const margin = line.width / 2 + 2;
	const clamp = (value: number, limit: number) => Math.max(0, Math.min(limit, value));
	const deviceLeft = Math.floor(clamp(left - margin, scene.width) * pixelRatio);
	const deviceRight = Math.ceil(clamp(right + margin, scene.width) * pixelRatio);
	const deviceTop = Math.floor(clamp(top - margin, scene.height) * pixelRatio);
	const deviceBottom = Math.ceil(clamp(bottom + margin, scene.height) * pixelRatio);
	if (deviceRight <= deviceLeft || deviceBottom <= deviceTop) return null;
	const deviceHeight = Math.round(scene.height * pixelRatio);
	return { left: deviceLeft, bottom: deviceHeight - deviceBottom, width: deviceRight - deviceLeft, height: deviceBottom - deviceTop };
}

