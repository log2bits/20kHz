// The graph's GLSL. Every program takes points in CSS pixels from the plot's top left, and
// outputs premultiplied color.

const TO_CLIP = `
uniform vec2 size;
vec4 clipOf(vec2 point) {
	vec2 clip = point / size * 2.0 - 1.0;
	return vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

/** A shape filled with one color, like a pair of bounds, drawn as a triangle strip. A hatched
 *  one is filled with diagonal stripes instead, laid out in CSS pixels so they keep their
 *  spacing on any screen. */
export const FILL_SHADERS = {
	vertex: `#version 300 es
in vec2 point;
out vec2 pixel;
${TO_CLIP}
void main() {
	pixel = point;
	gl_Position = clipOf(point);
}`,
	fragment: `#version 300 es
precision mediump float;
in vec2 pixel;
uniform vec4 color;
uniform float hatchPeriod;
uniform float hatchWidth;
out vec4 fragmentColor;
void main() {
	float coverage = 1.0;
	if (hatchPeriod > 0.0) {
		// Distance across the stripes, which run at 45 degrees.
		float across = mod((pixel.x + pixel.y) * 0.70710678, hatchPeriod);
		float fromMiddle = abs(across - hatchPeriod * 0.5);
		coverage = clamp(hatchWidth * 0.5 - fromMiddle + 0.5, 0.0, 1.0);
	}
	fragmentColor = color * coverage;
}`,
};

/** A line, one quad per segment, each pixel covered by how far it sits inside a capsule around
 *  the segment. Capsules round the joins and the edges come out antialiased. A dashed line
 *  leaves out stretches by distance along it. */
export const LINE_SHADERS = {
	vertex: `#version 300 es
in vec2 corner;
in vec4 segment;
in float distanceBefore;
uniform float halfWidth;
out vec2 pixel;
flat out vec2 start;
flat out vec2 end;
flat out float startDistance;
${TO_CLIP}
void main() {
	vec2 along = segment.zw - segment.xy;
	float length = length(along);
	vec2 direction = length > 0.0001 ? along / length : vec2(1.0, 0.0);
	vec2 normal = vec2(-direction.y, direction.x);
	// A pixel more than the half width, for the antialiased edge.
	float reach = halfWidth + 1.0;
	pixel = mix(segment.xy, segment.zw, corner.x) + direction * (corner.x * 2.0 - 1.0) * reach + normal * corner.y * reach;
	start = segment.xy;
	end = segment.zw;
	startDistance = distanceBefore;
	gl_Position = clipOf(pixel);
}`,
	fragment: `#version 300 es
precision highp float;
in vec2 pixel;
flat in vec2 start;
flat in vec2 end;
flat in float startDistance;
uniform float halfWidth;
uniform vec4 color;
uniform float dashOn;
uniform float dashPeriod;
out vec4 fragmentColor;
void main() {
	vec2 along = end - start;
	float lengthSquared = max(dot(along, along), 0.000001);
	float share = clamp(dot(pixel - start, along) / lengthSquared, 0.0, 1.0);
	float away = length(pixel - (start + share * along));
	float coverage = clamp(halfWidth - away + 0.5, 0.0, 1.0);
	if (dashPeriod > 0.0) {
		float phase = mod(startDistance + share * sqrt(lengthSquared), dashPeriod);
		coverage *= clamp(dashOn - phase + 0.5, 0.0, 1.0);
	}
	fragmentColor = color * coverage;
}`,
};

/** Lays a picture over the plot at some opacity. Each line is drawn on its own first, so its
 *  overlapping joins don't show darker, then laid on with this. */
export const LAYER_SHADERS = {
	vertex: `#version 300 es
in vec2 corner;
out vec2 place;
void main() {
	place = corner;
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`,
	fragment: `#version 300 es
precision mediump float;
in vec2 place;
uniform sampler2D layer;
uniform float opacity;
out vec4 fragmentColor;
void main() {
	fragmentColor = texture(layer, place) * opacity;
}`,
};

/** A haze from a brightness texture stretched over a box, filtered smooth between cells. A
 *  little noise per pixel, under one step of 8-bit color, keeps its gradients from banding. */
export const HAZE_SHADERS = {
	vertex: `#version 300 es
in vec2 corner;
uniform vec4 box;
out vec2 pixel;
${TO_CLIP}
void main() {
	pixel = mix(box.xy, box.zw, corner);
	gl_Position = clipOf(pixel);
}`,
	fragment: `#version 300 es
precision highp float;
in vec2 pixel;
uniform sampler2D brightness;
uniform vec4 box;
uniform vec2 halfCell;
uniform vec4 color;
uniform int pattern;
uniform float hatchPeriod;
uniform float ditherDot;
uniform float blockSize;
uniform float blockGap;
uniform float contourLevels;
uniform float contourWidth;
uniform float contourFill;
out vec4 fragmentColor;
const int HATCHED = 1;
const int DITHERED = 2;
const int PIXELATED = 3;
const int CONTOURS = 4;
float noise(vec2 at) {
	return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715))));
}
float bayer2(vec2 at) {
	at = floor(at);
	return fract(at.x / 2.0 + at.y * at.y * 0.75);
}
// Ordered dither thresholds, each size built from the one half its size.
float bayer4(vec2 at) {
	return bayer2(0.5 * at) * 0.25 + bayer2(at);
}
float bayer8(vec2 at) {
	return bayer4(0.5 * at) * 0.25 + bayer2(at);
}
// The screen brightness stored in the texture back to density, undoing the sRGB curve.
float densityOf(float shown) {
	return shown <= 0.04045 ? shown / 12.92 : pow((shown + 0.055) / 1.055, 2.4);
}
float amountAt(vec2 at) {
	// Cell centers land on the box's edges, as the curves' first and last points do.
	vec2 place = mix(halfCell, 1.0 - halfCell, (at - box.xy) / (box.zw - box.xy));
	return texture(brightness, place).r;
}
void main() {
	float coverage;
	if (pattern == HATCHED) {
		// Stripes at 45 degrees, wider where it's denser.
		float across = mod((pixel.x + pixel.y) * 0.70710678, hatchPeriod);
		float fromMiddle = abs(across - hatchPeriod * 0.5);
		float stripeWidth = amountAt(pixel) * hatchPeriod;
		// A stripe thinner than a pixel covers its middle pixel only partly, down to nothing.
		coverage = clamp(stripeWidth * 0.5 - fromMiddle + 0.5, 0.0, min(1.0, stripeWidth));
	} else if (pattern == DITHERED) {
		vec2 dot = floor(pixel / ditherDot);
		coverage = step(bayer8(dot) + 0.5 / 64.0, amountAt((dot + 0.5) * ditherDot));
	} else if (pattern == PIXELATED) {
		vec2 block = floor(pixel / blockSize);
		vec2 inside = pixel - block * blockSize;
		bool inGap = max(inside.x, inside.y) > blockSize - blockGap;
		coverage = inGap ? 0.0 : amountAt((block + 0.5) * blockSize);
	} else if (pattern == CONTOURS) {
		// Levels are shares of the peak density, so the outer line sits where curves still
		// gather rather than tracing lone outliers. Each step between levels is filled a
		// little brighter, so it reads as regions and not as more curves.
		float level = densityOf(amountAt(pixel)) * contourLevels;
		float nearest = clamp(floor(level + 0.5), 1.0, contourLevels - 1.0);
		float change = fwidth(level);
		float devicePixelsAway = abs(level - nearest) / max(change, 1e-6);
		float widthInDevicePixels = contourWidth / fwidth(pixel.x);
		// Where the density is flat there's no crossing to draw.
		float line = change > 1e-5 ? clamp(widthInDevicePixels * 0.5 - devicePixelsAway + 0.5, 0.0, 1.0) : 0.0;
		float step = min(floor(level), contourLevels - 1.0) / (contourLevels - 1.0);
		coverage = max(line, contourFill * step);
	} else {
		coverage = amountAt(pixel) + (noise(gl_FragCoord.xy) - 0.5) / 255.0;
	}
	fragmentColor = color * clamp(coverage, 0.0, 1.0);
}`,
};
