// Paints how likely a curve is to be at each level as a smooth shade, pixel by pixel. At each
// pixel column the curve's center and SD are read off its points, and each pixel is as dark as
// the normal spread's density there. Every column holds the same amount of shade, so where the
// curve is surer the shade is narrow and dark, and where it's unsure it's wide and faint. It
// fades out until it can't be seen. A shade only covers a strip around its curve, so this is a
// few hundred thousand pixels at most and needs no GPU.

/** One curve's shade, in CSS pixels across the canvas. Points that aren't finite leave a gap. */
export interface DensityStrip {
	xs: number[];
	centers: number[];
	/** One SD at each point, in pixels. */
	spreads: number[];
	/** How much shade each column holds: how solid it is on the line times its SD in pixels. */
	ink: number;
	/** The most solid a very sure stretch gets, so it never hides the line. */
	maxPeak: number;
	/** Red, green and blue, 0 to 255. */
	color: [number, number, number];
}

const CHANNELS = 4;
const OPAQUE = 255;
/** Below half a step of an 8-bit channel, the shade can't be seen, so it stops there. */
const INVISIBLE = 0.5 / OPAQUE;
let colors = new Float32Array(0);

/** The shades layered in order, as an image `width` by `height` device pixels. */
export function densityPixels(strips: DensityStrip[], width: number, height: number, pixelRatio: number): Uint8ClampedArray<ArrayBuffer> {
	// Premultiplied, so each strip can go over the ones before it by the usual "over" rule.
	if (colors.length !== width * height * CHANNELS) colors = new Float32Array(width * height * CHANNELS);
	else colors.fill(0);
	for (const strip of strips) paintStrip(strip, width, height, pixelRatio);
	const pixels = new Uint8ClampedArray(width * height * CHANNELS);
	for (let start = 0; start < pixels.length; start += CHANNELS) {
		const alpha = colors[start + 3];
		if (alpha === 0) continue;
		pixels[start] = colors[start] / alpha;
		pixels[start + 1] = colors[start + 1] / alpha;
		pixels[start + 2] = colors[start + 2] / alpha;
		pixels[start + 3] = alpha * OPAQUE;
	}
	return pixels;
}

function paintStrip(strip: DensityStrip, width: number, height: number, pixelRatio: number): void {
	const { xs, centers, spreads, ink, maxPeak, color } = strip;
	let point = 0;
	for (let column = 0; column < width; column++) {
		const x = (column + 0.5) / pixelRatio;
		while (point < xs.length - 2 && xs[point + 1] < x) point++;
		if (x < xs[0] || x > xs[xs.length - 1]) continue;
		const share = (x - xs[point]) / (xs[point + 1] - xs[point]);
		const center = centers[point] + share * (centers[point + 1] - centers[point]);
		const spread = spreads[point] + share * (spreads[point + 1] - spreads[point]);
		if (!Number.isFinite(center) || !Number.isFinite(spread) || spread <= 0) continue;
		const peak = Math.min(maxPeak, ink / spread);
		if (peak <= INVISIBLE) continue;
		const halfWidth = spread * Math.sqrt(2 * Math.log(peak / INVISIBLE));
		const firstRow = Math.max(0, Math.floor((center - halfWidth) * pixelRatio));
		const lastRow = Math.min(height - 1, Math.ceil((center + halfWidth) * pixelRatio));
		for (let row = firstRow; row <= lastRow; row++) {
			const offset = (row + 0.5) / pixelRatio - center;
			const alpha = peak * Math.exp(-0.5 * (offset / spread) ** 2);
			const start = (row * width + column) * CHANNELS;
			const under = 1 - alpha;
			colors[start] = color[0] * alpha + colors[start] * under;
			colors[start + 1] = color[1] * alpha + colors[start + 1] * under;
			colors[start + 2] = color[2] * alpha + colors[start + 2] * under;
			colors[start + 3] = alpha + colors[start + 3] * under;
		}
	}
}
