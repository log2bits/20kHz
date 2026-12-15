// Curve colors in OKLCH, at one lightness and chroma that read well on the theme's background.
// A curve added to the graph gets the hue farthest in OKLab from every other curve's, and keeps
// it.

import { theme, type Theme } from './theme.svelte';

/** The first curve's hue, a red. */
const FIRST_HUE = 25;
/** Where the sweep ends, a violet. */
const SWEEP_END_HUE = 305;
/** Blue is the after-EQ line's and a preview's, and purple is the EQ filters', so curves skip
 *  both. */
const SKIPPED_HUES: [number, number][] = [
	[232, 278],
	[288, 332],
];
const TONE: Record<Theme, { lightness: number; chroma: number }> = {
	dark: { lightness: 0.8, chroma: 0.13 },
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

/** A color at `hue` in degrees, at the theme's lightness and as much of its chroma as fits. */
interface Swatch {
	css: string;
	a: number;
	b: number;
}
const swatches = new Map<string, Swatch>();

function swatchAt(hue: number, theme_ = theme.current): Swatch {
	const key = `${theme_} ${hue}`;
	let swatch = swatches.get(key);
	if (!swatch) {
		const { lightness, chroma } = TONE[theme_];
		const fitted = fittedChroma(lightness, chroma, hue);
		const radians = (hue * Math.PI) / 180;
		swatch = { css: `oklch(${lightness} ${fitted.toFixed(4)} ${hue.toFixed(1)})`, a: fitted * Math.cos(radians), b: fitted * Math.sin(radians) };
		swatches.set(key, swatch);
	}
	return swatch;
}

/** Whole degrees a new curve's hue can be, blue and purple left out. */
const CANDIDATE_HUES = Array.from({ length: 360 }, (_, hue) => hue).filter((hue) => SKIPPED_HUES.every(([low, high]) => hue < low || hue > high));

/** The hue whose color is farthest in OKLab from the nearest of `taken`'s. */
function farthestHue(taken: number[]): number {
	if (taken.length === 0) return FIRST_HUE;
	const others = taken.map((hue) => swatchAt(hue));
	let best = { hue: FIRST_HUE, distance: -1 };
	for (const hue of CANDIDATE_HUES) {
		const { a, b } = swatchAt(hue);
		const nearest = Math.min(...others.map((other) => Math.hypot(a - other.a, b - other.b)));
		if (nearest > best.distance) best = { hue, distance: nearest };
	}
	return best.hue;
}

/** Evenly through the hues from red at 0 to violet at 1, blue and purple left out, for a fixed set of
 *  curves shown side by side. */
export function sweepColor(position: number): string {
	const index = Math.round(Math.min(1, Math.max(0, position)) * (SWEEP_HUES.length - 1));
	return swatchAt(SWEEP_HUES[index]).css;
}
/** Red round to violet, without blue and purple. */
const SWEEP_HUES = CANDIDATE_HUES.filter((hue) => hue >= FIRST_HUE && hue <= SWEEP_END_HUE);

/** Colors that stay with their curves. A curve keeps its hue while it's there, and a new one
 *  gets the hue farthest from every other's, so adding or removing one never recolors the rest. */
export class StickyColors {
	private hues = new Map<string, number>();

	colorsOf(ids: string[]): Map<string, string> {
		const shown = new Set(ids);
		for (const id of this.hues.keys()) if (!shown.has(id)) this.hues.delete(id);
		for (const id of ids) if (!this.hues.has(id)) this.hues.set(id, farthestHue([...this.hues.values()]));
		return new Map(ids.map((id) => [id, swatchAt(this.hues.get(id)!).css]));
	}
}
