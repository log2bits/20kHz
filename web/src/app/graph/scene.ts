// What the Library graph draws: every curve on the graph as drawn, against the flat reference
// if one is picked, with a search preview on top and the rest dimmed or hidden under it.

import type { Band, Series } from './Graph.svelte';
import { DISPLAY_GRID, fillGaps, subtract } from '../../lib/curveMath';
import type { Display, Library, LibraryItem } from '../../lib/library.svelte';
import type { AveragePreview, PreviewCurve } from '../../lib/averages';
import type { PreviewBackdrop } from '../library/preview.svelte';
import { graphScale } from '../../lib/graphScale.svelte';
import { deviceMode } from '../../lib/deviceMode.svelte';
import { isEarId } from '../../lib/ears';

/** A faint curve sits back behind the others, like one that goes into an average. */
export const FAINT_OPACITY = 0.4;
/** The curves on the graph while the search previews a product over them. */
const DIMMED_OPACITY = 0.22;
const LINE_WIDTH = 2.6;
const TARGET_WIDTH = 2.2;
const PREVIEW_AVERAGE = { color: 'var(--preview)', width: 2.75 };
/** Each of a preview's curves, sitting back behind their average and added up where they
 *  overlap. */
const PREVIEW_CURVE = { color: 'var(--preview)', width: 1, stacked: true };
/** A curve right on the average shows this opaque, and one far from it fades toward the
 *  faintest, but never out. Each is still well under the average's full line. */
const CLOSEST_OPACITY = 0.35;
const FARTHEST_OPACITY = 0.06;
/** How far a curve is from the average, as root mean square dB, when it's faded most of the
 *  way. */
const FADE_DISTANCE_DB = 4;
/** The graph shows at least this range, and grows in whole steps past it. */
export const BASE_DOMAIN_DB: [number, number] = [-20, 20];
const DOMAIN_STEP_DB = 5;
const NOTHING = DISPLAY_GRID.map(() => NaN);
/** With no flat curve, curves are drawn against this. */
const ZEROS = DISPLAY_GRID.map(() => 0);
/** A curve easing out of sight counts as hidden once it's this faint. */
const HIDDEN_BELOW_OPACITY = 0.01;

export interface ShownPreview {
	name: string;
	curves: AveragePreview;
	/** The solid line as drawn, the picked measurement or else the average, easing over from
	 *  the last one. */
	solid: number[];
	/** How far its lines have faded in, from 0 to 1. */
	appear: number;
	highlighted: number | null;
	backdrop: PreviewBackdrop;
}

const PREVIEW_CURVE_ID = 'preview-curve-';

/** Which of a preview's curves a line on the graph is, if it's one. */
export function previewCurveIndex(id: string | null): number | null {
	return id?.startsWith(PREVIEW_CURVE_ID) ? Number(id.slice(PREVIEW_CURVE_ID.length)) : null;
}

/** A line, and whether the graph's range grows to fit it, which it does unless it says not. */
export type SceneSeries = Series & { fitsRange?: boolean };

export interface Scene {
	series: SceneSeries[];
	bands: Band[];
}

export const opacityOf = (display: Display) => (display === 'faint' ? FAINT_OPACITY : 1);

/** How a curve is drawn, as numbers that can ease from one setting to the next: its opacity,
 *  how dashed its line is and how hatched its fill is, each from 0 to 1. */
type Look = [opacity: number, dash: number, hatch: number];

/** `backdrop` is what a search preview does to the curves under it, if one is showing. */
function lookOf(item: LibraryItem, library: Library, backdrop: PreviewBackdrop | null): Look {
	const display = library.shownAs(item);
	const isBounds = item.kind === 'bounds';
	// Bounds are what a preview is judged against, so they stay as they are under it.
	const previewBackdrop = isBounds ? null : backdrop;
	const hidden = display === 'hidden' || previewBackdrop === 'hide';
	// A preview dims the rest down to faint, and a faint one already is.
	const opacity = hidden ? 0 : Math.min(opacityOf(display), previewBackdrop ? DIMMED_OPACITY : 1);
	const dashed = item.dashed || item.id === library.eq.targetId;
	return [opacity, dashed && !isBounds ? 1 : 0, dashed && isBounds ? 1 : 0];
}

/** Where each curve's look is headed. */
export function curveLooks(library: Library, backdrop: PreviewBackdrop | null): Map<string, number[]> {
	return new Map(library.items.map((item) => [item.id, lookOf(item, library, backdrop)]));
}

/** How a curve's line is drawn from its values: as they are, or as most listeners hear them. */
export type Hearing = (values: number[]) => number[];

/** What every curve is drawn against: the curve picked as flat, else the middle of the shown
 *  kind's preference bounds when drawing vs preference, else zeros. */
export function flatReference(library: Library, hear: Hearing): number[] {
	const flat = library.items.find((item) => item.id === library.flatId) ?? (graphScale.versusPreference ? preferenceBoundsOf(library) : undefined);
	if (!flat) return ZEROS;
	const values = library.drawnOnGraph.get(flat.id)?.values ?? NOTHING;
	return fillGaps(hear(values));
}

/** The preference bounds of the kind shown, whose middle the graph is drawn against. */
export function preferenceBoundsOf(library: Library): LibraryItem | undefined {
	return library.items.find((item) => item.kind === 'bounds' && item.catalogId !== null && !isEarId(item.catalogId) && library.kindOf(item) === deviceMode.deviceKind);
}

/** A new curve fades in from nothing. */
export function lookFadingIn(target: number[]): number[] {
	const [, dash, hatch] = target;
	return [0, dash, hatch];
}

/** The key a band's upper or lower edge is kept under in a curve's shapes. */
function edgeKey(id: string, edge: 'upper' | 'lower'): string {
	return `${id}:${edge}`;
}

/** Each curve's line, and each band's two edges, as the graph draws them now and as most
 *  listeners hear them when that's on. They ease, so switching the scale moves the lines over. */
export function curveShapes(library: Library, hear: Hearing): Map<string, number[]> {
	const shapes = new Map<string, number[]>();
	for (const item of library.items) {
		const drawn = library.drawnOnGraph.get(item.id) ?? { values: NOTHING };
		if (drawn.upper && drawn.lower) {
			shapes.set(edgeKey(item.id, 'upper'), hear(drawn.upper));
			shapes.set(edgeKey(item.id, 'lower'), hear(drawn.lower));
		} else shapes.set(item.id, hear(drawn.values));
	}
	return shapes;
}

/** The scene with its eased inputs: the flat reference, each curve's shape and each curve's
 *  look, any of which may be partway from one setting to the next. Shapes come in already
 *  heard. A preview's lines go through `hear`, the graphs' ear-shift smoothing, and its solid
 *  line comes in already heard. */
export function compareScene(library: Library, preview: ShownPreview | null, reference: number[], shapes: ReadonlyMap<string, number[]>, looks: ReadonlyMap<string, number[]>, hear: Hearing): Scene {
	const relative = (values: number[]) => keptFor(againstReference, values, reference, () => subtract(values, reference));
	const series: SceneSeries[] = [];
	const bands: Band[] = [];
	for (const item of library.items) {
		const [opacity, dash, hatch] = looks.get(item.id) ?? lookOf(item, library, preview?.backdrop ?? null);
		const hidden = opacity < HIDDEN_BELOW_OPACITY;
		const color = library.colorOf(item);
		const upper = shapes.get(edgeKey(item.id, 'upper'));
		const lower = shapes.get(edgeKey(item.id, 'lower'));
		if (upper && lower) {
			bands.push({ id: item.id, label: item.name, upper: relative(upper), lower: relative(lower), color, hidden, opacity, hatch });
			continue;
		}
		const isTarget = item.id === library.eq.targetId;
		series.push({ id: item.id, label: item.name, color, values: relative(shapes.get(item.id) ?? NOTHING), dash, width: isTarget ? TARGET_WIDTH : LINE_WIDTH, hidden, opacity });
	}
	if (preview) series.push(...previewSeries(preview, (values) => relative(hear(values)), relative));
	return { series, bands };
}

/** A preview as each of its curves, dimmed, with their average over them. The measurement
 *  picked out takes the average's place. One curve on its own is drawn as a line, since adding
 *  it puts just that on the graph. */
function previewSeries({ name, curves, solid, appear, highlighted }: ShownPreview, drawnOf: Hearing, relative: (values: number[]) => number[]): SceneSeries[] {
	const solidStyle = { ...PREVIEW_AVERAGE, opacity: appear };
	const labelOf = (curve: PreviewCurve) => (curve.measurement === null ? curve.label : `${name}, ${curve.label}`);
	if (curves.curves.length === 1) {
		const [lone] = curves.curves;
		return [{ id: 'preview-lone', label: labelOf(lone), values: relative(solid), ...solidStyle }];
	}
	// One odd curve, like an in-ear that didn't seal, would stretch the range far past the rest.
	const each: SceneSeries[] = curves.curves.map((curve, index) => ({
		id: `${PREVIEW_CURVE_ID}${index}`,
		label: labelOf(curve),
		values: drawnOf(curve.values),
		opacity: keptFor(opacityNearAverage, curve.values, curves.average, () => opacityByDistance(curve.values, curves.average)) * appear,
		...PREVIEW_CURVE,
		fitsRange: false,
	}));
	const picked = curves.curves.find(({ measurement }) => measurement !== null && measurement === highlighted);
	const middle = picked
		? { id: `preview-${picked.measurement}`, label: labelOf(picked), values: relative(solid), ...solidStyle }
		: { id: 'preview-average', label: `${name} ${curves.middle ?? 'average'}`, values: relative(solid), ...solidStyle };
	return [...each, middle];
}

/** Results kept by the curve they came from, and what it was compared with. The scene is built
 *  again on every frame of a fade, and handing the graph the same arrays lets it keep each
 *  curve's shape on the GPU rather than send hundreds of curves again. */
type Kept<Result> = WeakMap<number[], { other: number[]; result: Result }>;
const againstReference: Kept<number[]> = new WeakMap();
const opacityNearAverage: Kept<number> = new WeakMap();

function keptFor<Result>(kept: Kept<Result>, values: number[], other: number[], work: () => Result): Result {
	const found = kept.get(values);
	if (found?.other === other) return found.result;
	const result = work();
	kept.set(values, { other, result });
	return result;
}

function opacityByDistance(values: number[], average: number[]): number {
	const squares = values.map((value, index) => (value - average[index]) ** 2).filter(Number.isFinite);
	const distance = Math.sqrt(squares.reduce((total, square) => total + square, 0) / squares.length);
	const closeness = Math.exp(-((distance / FADE_DISTANCE_DB) ** 2));
	return FARTHEST_OPACITY + (CLOSEST_OPACITY - FARTHEST_OPACITY) * closeness;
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
