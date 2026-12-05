// Curve colors from a smooth sweep through hue in OKLCH. Lightness and chroma are the averages
// of the Catppuccin accent colors, so the sweep sits with the theme. Curves get colors in the
// order of where they start at the left edge, so the left of the graph reads as a rainbow.

import { theme, type Theme } from './theme.svelte';

/** From Catppuccin red round to mauve. */
const HUE_RANGE: [number, number] = [3, 305];
/** Blue is the after-EQ line's, so curves skip it. */
const SKIPPED_HUES: [number, number] = [232, 278];
const TONE: Record<Theme, { lightness: number; chroma: number }> = {
	dark: { lightness: 0.828, chroma: 0.101 },
	light: { lightness: 0.627, chroma: 0.172 },
};
const GAMUT_SEARCH_STEPS = 12;

/** OKLCH to linear sRGB, per Bjorn Ottosson's OKLab matrices. */
function linearRgb(lightness: number, chroma: number, hue: number): [number, number, number] {
	const a = chroma * Math.cos((hue * Math.PI) / 180);
	const b = chroma * Math.sin((hue * Math.PI) / 180);
	const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
		-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
		-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
	];
}

function inGamut(lightness: number, chroma: number, hue: number): boolean {
	return linearRgb(lightness, chroma, hue).every((channel) => channel >= 0 && channel <= 1);
}

/** The averaged chroma doesn't fit sRGB at every hue. Browsers clip those unevenly, so pull
 *  chroma back to the gamut edge instead, which keeps the sweep smooth. */
function fittedChroma(lightness: number, chroma: number, hue: number): number {
	if (inGamut(lightness, chroma, hue)) return chroma;
	let low = 0;
	let high = chroma;
	for (let step = 0; step < GAMUT_SEARCH_STEPS; step++) {
		const middle = (low + high) / 2;
		if (inGamut(lightness, middle, hue)) low = middle;
		else high = middle;
	}
	return low;
}

/** The hue at `position` from 0 to 1, stepping over the skipped hues. */
function hueAt(position: number): number {
	const skipped = SKIPPED_HUES[1] - SKIPPED_HUES[0];
	const hue = HUE_RANGE[0] + Math.min(1, Math.max(0, position)) * (HUE_RANGE[1] - HUE_RANGE[0] - skipped);
	return hue >= SKIPPED_HUES[0] ? hue + skipped : hue;
}

export function sweepColor(position: number): string {
	const { lightness, chroma } = TONE[theme.current];
	const hue = hueAt(position);
	return `oklch(${lightness} ${fittedChroma(lightness, chroma, hue).toFixed(4)} ${hue.toFixed(1)})`;
}

/** Where a curve starts at the left edge of the graph: its first real value. */
function startLevel(values: number[]): number {
	return values.find(Number.isFinite) ?? 0;
}

/** A color per id, the highest start red and the lowest mauve. */
export function colorsByStart(curves: { id: string; values: number[] }[]): Map<string, string> {
	const ordered = curves
		.map(({ id, values }) => ({ id, start: startLevel(values) }))
		.sort((a, b) => b.start - a.start || a.id.localeCompare(b.id));
	const last = Math.max(1, ordered.length - 1);
	return new Map(ordered.map(({ id }, index) => [id, sweepColor(ordered.length === 1 ? 0 : index / last)]));
}
