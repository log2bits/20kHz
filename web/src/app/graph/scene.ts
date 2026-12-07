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
/** Cells have dark gaps between them, so they can be brighter than a smooth haze. */
const PREVIEW_CELLS = { color: 'var(--preview)', opacity: 0.7 };
/** The lowest and highest curve around a bounded haze. */
const PREVIEW_RANGE = { color: 'var(--preview)', width: 1, dashed: true, opacity: 0.6 };
/** How the haze looks, while it's an experiment: curves counted into square cells, a density
 *  between lines at the lowest and highest curve, or a smooth density. ?haze=bounded and the
 *  like in the address picks one. */
const HAZE_LOOKS = ['cells', 'bounded', 'smooth'] as const;
const pickedLook = new URLSearchParams(location.search).get('haze');
const HAZE_LOOK = HAZE_LOOKS.find((look) => look === pickedLook) ?? 'cells';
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
		if (drawn.spread && item.showSpread) {
			bands.push({ id: `${item.id}-spread`, upper: relative(drawn.spread.upper), lower: relative(drawn.spread.lower), color, hidden, opacity, fitsRange: false });
		}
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

/** A preview as a haze of its curves, bright where they bunch up, with the measurement under
 *  the pointer drawn over it. One curve on its own is drawn as a line, since adding it puts just
 *  that on the graph. */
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
	const picked = curves.measurements.find(({ measurement }) => measurement === highlighted);
	const pickedLine = picked ? [line(picked)] : [];
	if (HAZE_LOOK === 'cells') return { series: pickedLine, hazes: [{ id: 'preview-haze', kind: 'cells', curves: curves.curves.map(relative), ...PREVIEW_CELLS }] };
	const bounded = HAZE_LOOK === 'bounded';
	const haze: Haze = { id: 'preview-haze', kind: 'density', density: densityAgainst(curves.curves, reference, relative, bounded), ...PREVIEW_HAZE };
	if (!bounded) return { series: pickedLine, hazes: [haze] };
	const range = rangeOf(curves.curves.map(relative));
	const edges: SceneSeries[] = [
		{ id: 'preview-highest', label: `${name}, highest`, values: range.upper, ...PREVIEW_RANGE, fitsRange: false },
		{ id: 'preview-lowest', label: `${name}, lowest`, values: range.lower, ...PREVIEW_RANGE, fitsRange: false },
	];
	return { series: [...edges, ...pickedLine], hazes: [haze] };
}

/** The last density made, since the scene is rebuilt on every change and a brand's takes a
 *  moment. It's kept for the same curves against the same reference. */
let lastDensity: { curves: number[][]; reference: number[] | null; density: Density } | null = null;

function densityAgainst(curves: number[][], reference: number[] | null, relative: (values: number[]) => number[], clipToRange: boolean): Density {
	if (lastDensity?.curves === curves && lastDensity.reference === reference) return lastDensity.density;
	lastDensity = { curves, reference, density: densityOf(curves.map(relative), clipToRange) };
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
