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
uniform float cellSize;
uniform float cellGap;
out vec4 fragmentColor;
float noise(vec2 at) {
	return fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715))));
}
void main() {
	vec2 across = (pixel - box.xy) / (box.zw - box.xy);
	float amount;
	if (cellSize > 0.0) {
		vec2 inside = mod(pixel - box.xy, cellSize);
		bool inGap = max(inside.x, inside.y) > cellSize - cellGap;
		amount = inGap ? 0.0 : texture(brightness, across).r;
	} else {
		// Cell centers land on the box's edges, as the curves' first and last points do.
		amount = texture(brightness, mix(halfCell, 1.0 - halfCell, across)).r + (noise(gl_FragCoord.xy) - 0.5) / 255.0;
	}
	fragmentColor = color * clamp(amount, 0.0, 1.0);
}`,
};
