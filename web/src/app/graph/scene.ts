// What the Compare graph draws: every curve on the graph as drawn, against the flat reference
// if one is picked, with a search preview on top and the rest dimmed or hidden under it.

import type { Band, Series } from '../../components/Graph.svelte';
import { DISPLAY_GRID, fillGaps, subtract } from '../../lib/curveMath';
import type { Display, Library } from '../../lib/library.svelte';
import type { AveragePreview } from '../../lib/averages';
import type { PreviewBackdrop } from '../library/preview.svelte';

/** A faint curve sits back behind the others, like one that goes into an average. */
const FAINT_OPACITY = 0.22;
/** The curves on the graph while the search previews a product over them. */
const DIMMED_OPACITY = 0.22;
const LINE_WIDTH = 2.6;
const TARGET_WIDTH = 2.2;
const PREVIEW_AVERAGE = { color: 'var(--preview)', width: 2.75 };
/** Each of a preview's curves, sitting back behind their average. */
const PREVIEW_CURVE = { color: 'var(--preview)', width: 1, opacity: 0.2 };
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

/** A line, and whether the graph's range grows to fit it, which it does unless it says not. */
export type SceneSeries = Series & { fitsRange?: boolean };

export interface Scene {
	series: SceneSeries[];
	bands: Band[];
}

const opacityOf = (display: Display) => (display === 'faint' ? FAINT_OPACITY : 1);

export function compareScene(library: Library, preview: ShownPreview | null): Scene {
	const flat = library.items.find((item) => item.id === library.flatId);
	const reference = flat ? fillGaps(library.drawn.get(flat.id)?.values ?? NOTHING) : null;
	const relative = (values: number[]) => (reference ? subtract(values, reference) : values);
	const backdropOpacity = preview ? DIMMED_OPACITY : 1;
	const backdropHidden = preview?.backdrop === 'hide';

	const series: SceneSeries[] = [];
	const bands: Band[] = [];
	for (const item of library.items) {
		const drawn = library.drawn.get(item.id) ?? { values: NOTHING };
		const hidden = item.display === 'hidden' || backdropHidden;
		// A preview dims the rest down to faint, and a faint one already is.
		const opacity = Math.min(opacityOf(item.display), backdropOpacity);
		const color = library.colorOf(item);
		if (drawn.upper && drawn.lower) {
			bands.push({ id: item.id, label: item.name, upper: relative(drawn.upper), lower: relative(drawn.lower), color, hidden, opacity, hatchWidth: item.dashed ? LINE_WIDTH : 0 });
			continue;
		}
		const isTarget = item.id === library.eq.targetId;
		series.push({ id: item.id, label: item.name, color, values: relative(drawn.values), dashed: isTarget || item.dashed, width: isTarget ? TARGET_WIDTH : LINE_WIDTH, hidden, opacity });
	}
	if (preview) series.push(...previewSeries(preview, relative));
	return { series, bands };
}

/** A preview as each of its curves, dimmed, with their average over them. The measurement
 *  under the pointer takes the average's place. One curve on its own is drawn as a line, since
 *  adding it puts just that on the graph. */
function previewSeries({ name, curves, highlighted, measurers }: ShownPreview, relative: (values: number[]) => number[]): SceneSeries[] {
	const line = ({ measurement, values }: AveragePreview['measurements'][number]): Series =>
		({ id: `preview-${measurement}`, label: `${name}, ${measurers.get(measurement) ?? 'measurement'}`, values: relative(values), ...PREVIEW_AVERAGE });
	if (curves.curves.length === 1) {
		const lone = curves.measurements[0];
		return [lone ? line(lone) : { id: 'preview-lone', label: name, values: relative(curves.curves[0]), ...PREVIEW_AVERAGE }];
	}
	// One odd curve, like an in-ear that didn't seal, would stretch the range far past the rest.
	const each: SceneSeries[] = curves.curves.map((values, index) => ({ id: `preview-curve-${index}`, label: name, values: relative(values), ...PREVIEW_CURVE, fitsRange: false }));
	const picked = curves.measurements.find(({ measurement }) => measurement === highlighted);
	return [...each, picked ? line(picked) : { id: 'preview-average', label: `${name} average`, values: relative(curves.average), ...PREVIEW_AVERAGE }];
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
	for (const band of bands) if (!band.hidden) [...band.upper, ...band.lower].forEach(include);
	return [low, high];
}
