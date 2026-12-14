// The graph's GLSL. Every program takes points in CSS pixels from the plot's top left, and
// outputs premultiplied color.

const TO_CLIP = `
uniform vec2 size;
vec4 clipOf(vec2 point) {
	vec2 clip = point / size * 2.0 - 1.0;
	return vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

/** The most grid lines a band can carry each way. */
export const MOST_GRID_LINES = 64;

/** A pair of bounds, drawn as a triangle strip between its edges and filled flat, or with
 *  `fades`, fading toward the height fade.x, solid fade.y pixels from it. It can carry
 *  the plot's grid, 1px lines at `gridXs` and `gridYs` in CSS pixels, in `gridColor`, so an
 *  opaque band doesn't hide it. `pixelRatio` is device pixels per CSS pixel, so the lines come
 *  out as crisp as the grid drawn around the band. */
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
precision highp float;
in vec2 pixel;
uniform vec4 color;
uniform vec4 gridColor;
uniform float gridXs[${MOST_GRID_LINES}];
uniform float gridYs[${MOST_GRID_LINES}];
uniform int gridXCount;
uniform int gridYCount;
uniform float pixelRatio;
uniform int fades;
uniform vec2 fade;
out vec4 fragmentColor;
// How much of this device pixel a 1 CSS pixel line centered on \`line\` covers, along one axis.
float covered(float at, float line) {
	return clamp(pixelRatio * 0.5 + 0.5 - abs(at - line) * pixelRatio, 0.0, 1.0);
}
void main() {
	float grid = 0.0;
	for (int index = 0; index < gridXCount; index++) grid = max(grid, covered(pixel.x, gridXs[index]));
	for (int index = 0; index < gridYCount; index++) grid = max(grid, covered(pixel.y, gridYs[index]));
	fragmentColor = mix(color, gridColor, grid);
	if (fades == 1) fragmentColor *= clamp(abs(pixel.y - fade.x) / fade.y, 0.0, 1.0);
}`,
};

/** A line, one quad per segment, each pixel covered by how far it sits inside a capsule around
 *  the segment. Capsules round the joins and the edges come out antialiased. Where neighboring
 *  capsules overlap, only the nearest segment covers the pixel, the earlier one on a tie, so
 *  joins aren't covered twice. A dashed line leaves out stretches by distance along it.
 *
 *  segment2 is this segment, 0 and 1 the two before it, 3 and 4 the two after. Each extra is
 *  how far along the line the segment starts, then 1 if the next one carries on from it. */
export const LINE_SHADERS = {
	vertex: `#version 300 es
in vec2 corner;
in vec4 segment0;
in vec4 segment1;
in vec4 segment2;
in vec4 segment3;
in vec4 segment4;
in vec2 extra0;
in vec2 extra1;
in vec2 extra2;
in vec2 extra3;
uniform float halfWidth;
// top, pixels per dB, lowest and highest, as LevelScale in plotRenderer.ts.
uniform vec4 levelScale;
out vec2 pixel;
flat out vec4 own;
flat out float startDistance;
flat out vec4 before1;
flat out vec4 before2;
flat out vec4 after1;
flat out vec4 after2;
// Whether before2, before1, after1 and after2 join up with this segment.
flat out vec4 joined;
${TO_CLIP}
vec4 placed(vec4 segment) {
	vec2 levels = clamp(segment.yw, levelScale.z, levelScale.w);
	vec2 ys = (levelScale.x - levels) * levelScale.y;
	return vec4(segment.x, ys.x, segment.z, ys.y);
}
void main() {
	own = placed(segment2);
	vec2 along = own.zw - own.xy;
	float length = length(along);
	vec2 direction = length > 0.0001 ? along / length : vec2(1.0, 0.0);
	vec2 normal = vec2(-direction.y, direction.x);
	// A pixel more than the half width, for the antialiased edge.
	float reach = halfWidth + 1.0;
	pixel = mix(own.xy, own.zw, corner.x) + direction * (corner.x * 2.0 - 1.0) * reach + normal * corner.y * reach;
	startDistance = extra2.x;
	before1 = placed(segment1);
	before2 = placed(segment0);
	after1 = placed(segment3);
	after2 = placed(segment4);
	joined = vec4(extra0.y * extra1.y, extra1.y, extra2.y, extra2.y * extra3.y);
	gl_Position = clipOf(pixel);
}`,
	fragment: `#version 300 es
precision highp float;
in vec2 pixel;
flat in vec4 own;
flat in float startDistance;
flat in vec4 before1;
flat in vec4 before2;
flat in vec4 after1;
flat in vec4 after2;
flat in vec4 joined;
uniform float halfWidth;
uniform vec4 color;
uniform float dashOn;
uniform float dashPeriod;
out vec4 fragmentColor;
// Two segments work out a tie on their own, and float rounding can make both think the other
// is nearer. The later one gives way unless it's nearer by this much, so a tie never leaves a hole.
const float TIE_PX = 0.01;
float shareAlong(vec4 segment) {
	vec2 along = segment.zw - segment.xy;
	return clamp(dot(pixel - segment.xy, along) / max(dot(along, along), 0.000001), 0.0, 1.0);
}
float distanceTo(vec4 segment) {
	return length(pixel - mix(segment.xy, segment.zw, shareAlong(segment)));
}
void main() {
	float away = distanceTo(own);
	float coverage = clamp(halfWidth - away + 0.5, 0.0, 1.0);
	// Most of the quad is past the edge, so it skips the neighbors.
	if (coverage <= 0.0) discard;
	if (joined.y > 0.5 && distanceTo(before1) <= away) discard;
	if (joined.x > 0.5 && distanceTo(before2) <= away) discard;
	if (joined.z > 0.5 && distanceTo(after1) < away - TIE_PX) discard;
	if (joined.w > 0.5 && distanceTo(after2) < away - TIE_PX) discard;
	if (dashPeriod > 0.0) {
		float phase = mod(startDistance + shareAlong(own) * length(own.zw - own.xy), dashPeriod);
		coverage *= clamp(dashOn - phase + 0.5, 0.0, 1.0);
	}
	fragmentColor = color * coverage;
}`,
};

/** Lays a run of stacked lines over the plot as they were drawn. */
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
out vec4 fragmentColor;
void main() {
	fragmentColor = texture(layer, place);
}`,
};
