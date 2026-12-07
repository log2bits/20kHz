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
const PREVIEW_SPREAD = { color: 'var(--preview)' };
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

export interface Scene {
	series: Series[];
	bands: SceneBand[];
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
	if (preview) {
		const shown = previewScene(preview, relative);
		series.push(...shown.series);
		bands.push(...shown.bands);
	}
	return { series, bands };
}

/** A preview as its average over the band its curves span, or the measurement under the
 *  pointer in the average's place. One curve on its own is drawn like an average, since adding it puts
 *  just that on the graph. */
function previewScene({ name, curves, highlighted, measurers }: ShownPreview, relative: (values: number[]) => number[]): Scene {
	const labelOf = (measurement: number) => `${name}, ${measurers.get(measurement) ?? 'measurement'}`;
	const line = ({ measurement, values }: AveragePreview['measurements'][number], style: Omit<Series, 'id' | 'label' | 'values'>): Series =>
		({ id: `preview-${measurement}`, label: labelOf(measurement), values: relative(values), ...style });
	if (!curves.average) return { series: curves.measurements.map((each) => line(each, PREVIEW_AVERAGE)), bands: [] };
	const bands: SceneBand[] = curves.spread ? [{ id: 'preview-spread', upper: relative(curves.spread.upper), lower: relative(curves.spread.lower), ...PREVIEW_SPREAD, fitsRange: false }] : [];
	// The measurement under the pointer takes the average's place over the band.
	const picked = curves.measurements.find(({ measurement }) => measurement === highlighted);
	const series = [picked ? line(picked, PREVIEW_AVERAGE) : { id: 'preview-average', label: `${name} average`, values: relative(curves.average), ...PREVIEW_AVERAGE }];
	return { series, bands };
}

/** The base range, grown in whole steps to fit anything shown past it. */
export function fittedDomain({ series, bands }: Scene): [number, number] {
	let [low, high] = BASE_DOMAIN_DB;
	const include = (value: number) => {
		if (!Number.isFinite(value)) return;
		low = Math.min(low, Math.floor(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
		high = Math.max(high, Math.ceil(value / DOMAIN_STEP_DB) * DOMAIN_STEP_DB);
	};
	for (const each of series) if (!each.hidden) each.values.forEach(include);
	for (const band of bands) if (!band.hidden && band.fitsRange) [...band.upper, ...band.lower].forEach(include);
	return [low, high];
}
