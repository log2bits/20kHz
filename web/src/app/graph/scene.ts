// What the Compare graph draws: every curve on the graph as drawn, against the flat reference
// if one is picked, with a search preview on top as a haze and the rest dimmed or hidden under it.

import type { Band, Haze, Series } from '../../components/Graph.svelte';
import { DISPLAY_GRID, fillGaps, subtract } from '../../lib/curveMath';
import type { Display, Library } from '../../lib/library.svelte';
import type { AveragePreview } from '../../lib/averages';
import { densityOf, type Density } from '../../lib/density';
import { rangeOf } from '../../lib/spread';
import type { PreviewBackdrop } from '../library/preview.svelte';

/** A faint curve sits back behind the others, like one that goes into an average. */
const FAINT_OPACITY = 0.22;
/** The curves on the graph while the search previews a product over them. */
const DIMMED_OPACITY = 0.22;
const LINE_WIDTH = 2.6;
const TARGET_WIDTH = 2.2;
const PREVIEW_AVERAGE = { color: 'var(--preview)', width: 2.75 };
const PREVIEW_HAZE = { color: 'var(--preview)', opacity: 0.25 };
/** The lowest and highest curve, edging the haze. */
const PREVIEW_RANGE = { color: 'var(--preview)', width: 1, opacity: 0.6 };
/** The graph shows at least this range, and grows in whole steps past it. */
export const BASE_DOMAIN_DB: [number, number] = [-20, 20];
const DOMAIN_STEP_DB = 5;
const NOTHING = DISPLAY_GRID.map(() => NaN);

export interface ShownPreview {
	name: string;
	curves: AveragePreview;
	highlighted: number | null;
	backdrop: PreviewBackdrop;
	/** Who measured each measurement, by its id. */
	measurers: Map<number, string>;
}

/** A band, and whether the graph's range grows to fit it. The band an average's curves span
 *  doesn't, since one odd curve, like an in-ear that didn't seal, would stretch it far past
 *  every line. */
export type SceneBand = Band & { fitsRange: boolean };
/** A line, and whether the graph's range grows to fit it, which it does unless it says not. */
export type SceneSeries = Series & { fitsRange?: boolean };

export interface Scene {
	series: SceneSeries[];
	bands: SceneBand[];
	hazes: Haze[];
}

const opacityOf = (display: Display) => (display === 'faint' ? FAINT_OPACITY : 1);

export function compareScene(library: Library, preview: ShownPreview | null): Scene {
	const flat = library.items.find((item) => item.id === library.flatId);
	const reference = flat ? fillGaps(library.drawn.get(flat.id)?.values ?? NOTHING) : null;
	const relative = (values: number[]) => (reference ? subtract(values, reference) : values);
	const backdropOpacity = preview ? DIMMED_OPACITY : 1;
	const backdropHidden = preview?.backdrop === 'hide';

	const series: Series[] = [];
	const bands: SceneBand[] = [];
	for (const item of library.items) {
		const drawn = library.drawn.get(item.id) ?? { values: NOTHING };
		const hidden = item.display === 'hidden' || backdropHidden;
		// A preview dims the rest down to faint, and a faint one already is.
		const opacity = Math.min(opacityOf(item.display), backdropOpacity);
		const color = library.colorOf(item);
		if (drawn.upper && drawn.lower) {
			bands.push({ id: item.id, label: item.name, upper: relative(drawn.upper), lower: relative(drawn.lower), color, hidden, opacity, hatchWidth: item.dashed ? LINE_WIDTH : 0, fitsRange: true });
			continue;
		}
		const isTarget = item.id === library.eq.targetId;
		series.push({ id: item.id, label: item.name, color, values: relative(drawn.values), dashed: isTarget || item.dashed, width: isTarget ? TARGET_WIDTH : LINE_WIDTH, hidden, opacity });
	}
	if (!preview) return { series, bands, hazes: [] };
	const shown = previewScene(preview, reference, relative);
	return { series: [...series, ...shown.series], bands, hazes: shown.hazes };
}

/** A preview as a haze of its curves, bright where they bunch up, edged by the lowest and
 *  highest of them, with their average down the middle. The measurement under the pointer
 *  takes the average's place. One curve on its own is drawn as a line, since adding it puts
 *  just that on the graph. */
function previewScene(
	{ name, curves, highlighted, measurers }: ShownPreview,
	reference: number[] | null,
	relative: (values: number[]) => number[],
): Pick<Scene, 'series' | 'hazes'> {
	const line = ({ measurement, values }: AveragePreview['measurements'][number]): Series =>
		({ id: `preview-${measurement}`, label: `${name}, ${measurers.get(measurement) ?? 'measurement'}`, values: relative(values), ...PREVIEW_AVERAGE });
	if (curves.curves.length === 1) {
		const lone = curves.measurements[0];
		return { series: [lone ? line(lone) : { id: 'preview-lone', label: name, values: relative(curves.curves[0]), ...PREVIEW_AVERAGE }], hazes: [] };
	}
	const range = rangeOf(curves.curves.map(relative));
	const picked = curves.measurements.find(({ measurement }) => measurement === highlighted);
	const series: SceneSeries[] = [
		{ id: 'preview-highest', label: `${name}, highest`, values: range.upper, ...PREVIEW_RANGE, fitsRange: false },
		{ id: 'preview-lowest', label: `${name}, lowest`, values: range.lower, ...PREVIEW_RANGE, fitsRange: false },
		picked ? line(picked) : { id: 'preview-average', label: `${name} average`, values: relative(curves.average), ...PREVIEW_AVERAGE },
	];
	return { series, hazes: [{ id: 'preview-haze', density: densityAgainst(curves.curves, reference, relative), ...PREVIEW_HAZE }] };
}

/** The last density made, since the scene is rebuilt on every change and a brand's takes a
 *  moment. It's kept for the same curves against the same reference. */
let lastDensity: { curves: number[][]; reference: number[] | null; density: Density } | null = null;

function densityAgainst(curves: number[][], reference: number[] | null, relative: (values: number[]) => number[]): Density {
	if (lastDensity?.curves === curves && lastDensity.reference === reference) return lastDensity.density;
	lastDensity = { curves, reference, density: densityOf(curves.map(relative)) };
	return lastDensity.density;
}

/** The base range, grown in whole steps to fit anything shown past it. */
export function fittedDomain({ series, bands }: Pick<Scene, 'series' | 'bands'>): [number, number] {
	let [low, high] = BASE_DOMAIN_DB;
	const include = (value: number) => {
		if (!Number.isFinite(value)) return;
		low = Math.min(low, Math.floor(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
		high = Math.max(high, Math.ceil(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
	};
	for (const each of series) if (!each.hidden && each.fitsRange !== false) each.values.forEach(include);
	for (const band of bands) if (!band.hidden && band.fitsRange) [...band.upper, ...band.lower].forEach(include);
	return [low, high];
}
