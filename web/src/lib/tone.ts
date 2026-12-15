// Every hue in the app sits at one OKLCH lightness and chroma per theme: the curves, the blue,
// the EQ's orange, percentiles and warnings. Each tone is the most chroma every hue can reach
// in sRGB at that lightness, so no hue gets clipped duller than the rest. theme.css writes its
// colors out as oklch() at these numbers, and kit.test.ts holds it to them.

import type { Theme } from './theme.svelte';

export const TONE: Record<Theme, { lightness: number; chroma: number }> = {
	dark: { lightness: 0.75, chroma: 0.127 },
	light: { lightness: 0.64, chroma: 0.108 },
};

/** OKLCH to linear sRGB, per Bjorn Ottosson's OKLab matrices. */
export function linearRgb(lightness: number, chroma: number, hue: number): [number, number, number] {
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

export function inGamut(lightness: number, chroma: number, hue: number): boolean {
	return linearRgb(lightness, chroma, hue).every((channel) => channel >= 0 && channel <= 1);
}
