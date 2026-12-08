// A sound percentile's color, from red at 0 through mauve and lavender to sapphire at 99. It mixes
// the theme's two nearest --percentile stops in OKLab, so the steps between them stay even.

/** How many --percentile-N stops theme.css defines. */
const STOP_COUNT = 4;
const TOP_PERCENTILE = 99;

export function percentileColor(percentile: number): string {
	const position = (Math.min(TOP_PERCENTILE, Math.max(0, percentile)) / TOP_PERCENTILE) * (STOP_COUNT - 1);
	const lower = Math.min(STOP_COUNT - 2, Math.floor(position));
	const towardUpper = Math.round((position - lower) * 100);
	return `color-mix(in oklab, var(--percentile-${lower}) ${100 - towardUpper}%, var(--percentile-${lower + 1}))`;
}
