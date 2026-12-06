// The graph's GLSL. Every program takes points in CSS pixels from the plot's top left, and
// outputs premultiplied color.

const TO_CLIP = `
uniform vec2 size;
vec4 clipOf(vec2 point) {
	vec2 clip = point / size * 2.0 - 1.0;
	return vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

/** A shape filled with one color, like a pair of bounds, drawn as a triangle strip. */
export const FILL_SHADERS = {
	vertex: `#version 300 es
in vec2 point;
${TO_CLIP}
void main() {
	gl_Position = clipOf(point);
}`,
	fragment: `#version 300 es
precision mediump float;
uniform vec4 color;
out vec4 fragmentColor;
void main() {
	fragmentColor = color;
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

/** How likely a curve is to be at each level. A strip around the curve, each corner carrying
 *  the curve's center and SD there, both blended straight across each column. Each pixel is as
 *  dark as the normal spread's density at its distance from the center. Every column holds the
 *  same amount of shade, so a sure stretch is narrow and dark and an unsure one wide and faint,
 *  and the strip reaches out to where the shade can't be seen. */
export const DENSITY_SHADERS = {
	vertex: `#version 300 es
in float x;
in float centerIn;
in float spreadIn;
in float side;
uniform float ink;
uniform float maxPeak;
uniform float invisible;
out float y;
out float center;
out float spread;
out float peak;
${TO_CLIP}
void main() {
	center = centerIn;
	spread = max(spreadIn, 0.0001);
	peak = min(maxPeak, ink / spread);
	float reach = peak > invisible ? spread * sqrt(2.0 * log(peak / invisible)) : 0.0;
	y = center + side * reach;
	gl_Position = clipOf(vec2(x, y));
}`,
	fragment: `#version 300 es
precision highp float;
in float y;
in float center;
in float spread;
in float peak;
uniform vec3 color;
out vec4 fragmentColor;
void main() {
	float sds = (y - center) / spread;
	float alpha = peak * exp(-0.5 * sds * sds);
	fragmentColor = vec4(color * alpha, alpha);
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
