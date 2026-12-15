// Curve colors at the theme's tone (tone.ts), one lightness and chroma that every hue fits.
// A curve added to the graph gets the hue farthest in OKLab from every other curve's, and keeps
// it.

import { theme } from './theme.svelte';
import { TONE } from './tone';

/** The first curve's hue, a red. */
const FIRST_HUE = 25;
/** Where the sweep ends, a violet. */
const SWEEP_END_HUE = 305;
/** Blue is the after-EQ line's and a preview's, so curves skip it. */
const SKIPPED_HUES: [number, number] = [232, 278];

/** A color at `hue` in degrees, at the theme's tone. */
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
		const radians = (hue * Math.PI) / 180;
		swatch = { css: `oklch(${lightness} ${chroma} ${hue.toFixed(1)})`, a: chroma * Math.cos(radians), b: chroma * Math.sin(radians) };
		swatches.set(key, swatch);
	}
	return swatch;
}

/** Whole degrees a new curve's hue can be, blue left out. */
const CANDIDATE_HUES = Array.from({ length: 360 }, (_, hue) => hue).filter((hue) => hue < SKIPPED_HUES[0] || hue > SKIPPED_HUES[1]);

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

/** Evenly through the hues from red at 0 to violet at 1, blue left out, for a fixed set of
 *  curves shown side by side. */
export function sweepColor(position: number): string {
	const index = Math.round(Math.min(1, Math.max(0, position)) * (SWEEP_HUES.length - 1));
	return swatchAt(SWEEP_HUES[index]).css;
}
/** Red round to violet, without blue. */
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
