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

/** How likely the truth is at each level around a curve. A strip around the curve that reaches
 *  as far as the spread does, each corner carrying how far from the curve it is, in dB, and
 *  which grid point it's at, both blended straight across. Each pixel looks up how solid the
 *  shade is there in a table of the real spread, one column per grid point. */
export const DENSITY_SHADERS = {
	vertex: `#version 300 es
in float x;
in float center;
in float point;
in float side;
uniform float pixelsPerDb;
uniform float fromDb;
uniform float toDb;
out float offsetDb;
out float pointOut;
${TO_CLIP}
void main() {
	offsetDb = side > 0.0 ? toDb : fromDb;
	pointOut = point;
	gl_Position = clipOf(vec2(x, center - offsetDb * pixelsPerDb));
}`,
	fragment: `#version 300 es
precision highp float;
in float offsetDb;
in float pointOut;
uniform sampler2D shades;
uniform float bins;
uniform float points;
uniform float fromDb;
uniform float toDb;
uniform vec3 color;
uniform float opacity;
out vec4 fragmentColor;
void main() {
	float level = (offsetDb - fromDb) / (toDb - fromDb) * (bins - 1.0);
	float alpha = texture(shades, vec2((level + 0.5) / bins, (pointOut + 0.5) / points)).r * opacity;
	// Noise smaller than one step of the 8-bit screen, so a slow fade doesn't show as bands.
	float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	alpha = clamp(alpha + noise / 255.0, 0.0, 1.0);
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
