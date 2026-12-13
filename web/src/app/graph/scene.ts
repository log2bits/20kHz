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
import type { DeviceKind } from '../../lib/types';

/** The curves on the graph while the search previews a product over them. */
const DIMMED_OPACITY = 0.22;
const LINE_WIDTH = 2.6;
const TARGET_WIDTH = 2.2;
/** A preview's average, in the preview's blue, cut out of its curves. */
const PREVIEW_AVERAGE = { color: 'var(--preview)', width: 2.75, knockout: true };
/** Each of a preview's curves, a 1px line, no brighter where they overlap. */
const PREVIEW_CURVE = { color: 'var(--preview)', width: 1, stacked: true };
/** A preview's curves are this solid far from the average and this solid on it. A curve's
 *  distance is how many spreads it sits from the average, frequency by frequency, as a root
 *  mean square, and most of the rise is gone by `CURVE_FADE_SPREADS`. So a curve that keeps
 *  inside the crowd is bright even where the crowd is wide. */
const FARTHEST_CURVE_OPACITY = 0.1;
const CLOSEST_CURVE_OPACITY = 0.8;
const CURVE_FADE_SPREADS = 1;
/** Where the curves all but agree, a curve's distance is still measured against this much. */
const MIN_SPREAD_DB = 0.25;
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

/** How a curve is drawn, as numbers that can ease from one setting to the next: its opacity
 *  and how dashed its line is, each from 0 to 1. */
type Look = [opacity: number, dash: number];

/** `backdrop` is what a search preview does to the curves under it, if one is showing. */
function lookOf(item: LibraryItem, library: Library, backdrop: PreviewBackdrop | null): Look {
	const display = library.shownAs(item);
	const isBounds = item.kind === 'bounds';
	// Bounds are what a preview is judged against, so they stay as they are under it.
	const previewBackdrop = isBounds ? null : backdrop;
	const hidden = display === 'hidden' || previewBackdrop === 'hide';
	// A preview dims the rest.
	const opacity = hidden ? 0 : previewBackdrop ? DIMMED_OPACITY : 1;
	const dashed = item.dashed || item.id === library.eq.targetId;
	return [opacity, dashed && !isBounds ? 1 : 0];
}

/** Where each curve's look is headed. */
export function curveLooks(library: Library, backdrop: PreviewBackdrop | null): Map<string, number[]> {
	return new Map(library.items.map((item) => [item.id, lookOf(item, library, backdrop)]));
}

/** How a curve's line is drawn from its values: as they are, or as most listeners hear them. */
export type Hearing = (values: number[]) => number[];

/** What every curve is drawn against: the curve picked as flat, else the middle of the shown
 *  kind's preference bounds when drawing vs preference, else zeros. Vs preference, a flat curve
 *  of another kind is taken on its own middle, as it's drawn. */
export function flatReference(library: Library, hear: Hearing): number[] {
	const picked = library.items.find((item) => item.id === library.flatId);
	const flat = picked ?? (graphScale.versusPreference ? preferenceBoundsOf(library) : undefined);
	if (!flat) return ZEROS;
	const values = fillGaps(hear(library.drawnOnGraph.get(flat.id)?.values ?? NOTHING));
	const shift = picked ? ownMiddleShift(library, hear)(picked) : null;
	return shift ? subtract(values, shift) : values;
}

/** The preference bounds of the kind shown, whose middle the graph is drawn against. */
export function preferenceBoundsOf(library: Library): LibraryItem | undefined {
	return library.items.find((item) => isPreferenceBounds(item) && library.kindOf(item) === deviceMode.deviceKind);
}

/** A new curve fades in from nothing. */
export function lookFadingIn(target: number[]): number[] {
	const [, dash] = target;
	return [0, dash];
}

/** The key a band's upper or lower edge is kept under in a curve's shapes. */
function edgeKey(id: string, edge: 'upper' | 'lower'): string {
	return `${id}:${edge}`;
}

/** Each curve's line, and each band's two edges, as the graph draws them now and as most
 *  listeners hear them when that's on. They ease, so switching the scale moves the lines over. */
export function curveShapes(library: Library, hear: Hearing): Map<string, number[]> {
	const shapes = new Map<string, number[]>();
	const onOwnMiddle = ownMiddleShift(library, hear);
	const shared = sharedBand(library, hear);
	for (const item of library.items) {
		const drawn = library.drawnOnGraph.get(item.id) ?? { values: NOTHING };
		const shift = onOwnMiddle(item);
		const shaped = (values: number[]) => (shift ? subtract(hear(values), shift) : hear(values));
		if (shared && item.id === shared.id) {
			shapes.set(edgeKey(item.id, 'upper'), shared.upper);
			shapes.set(edgeKey(item.id, 'lower'), shared.lower);
		} else if (drawn.upper && drawn.lower) {
			shapes.set(edgeKey(item.id, 'upper'), shaped(drawn.upper));
			shapes.set(edgeKey(item.id, 'lower'), shaped(drawn.lower));
		} else shapes.set(item.id, shaped(drawn.values));
	}
	return shapes;
}

/** Vs preference, every curve sits against its own kind's preference middle, so headphones and
 *  in-ears line up side by side. The graph takes the middle of the kind in use off everything,
 *  so a curve of another kind is moved by the gap between the two middles first. With no middle
 *  for its kind on hand, it's left as it is. A curve picked as flat keeps this: the others are
 *  drawn relative to it as it sits on its middle. */
function ownMiddleShift(library: Library, hear: Hearing): (item: LibraryItem) => number[] | null {
	if (!graphScale.versusPreference) return () => null;
	const middles = new Map<DeviceKind, number[]>();
	for (const item of library.items) {
		const kind = library.kindOf(item);
		if (!isPreferenceBounds(item) || kind === null || middles.has(kind)) continue;
		middles.set(kind, fillGaps(hear(library.drawnOnGraph.get(item.id)?.values ?? NOTHING)));
	}
	const inUse = middles.get(deviceMode.deviceKind);
	if (!inUse) return () => null;
	const gaps = new Map([...middles].filter(([kind]) => kind !== deviceMode.deviceKind).map(([kind, middle]) => [kind, subtract(middle, inUse)]));
	return (item) => {
		const kind = library.kindOf(item);
		return kind === null ? null : (gaps.get(kind) ?? null);
	};
}

/** Vs preference, the one band the graph shows: the kind in use's bounds, on its middle, but
 *  as wide as every kind's are on average, since every kind is drawn against its own middle.
 *  Null off vs preference, or with only one kind's bounds. */
function sharedBand(library: Library, hear: Hearing): { id: string; upper: number[]; lower: number[] } | null {
	if (!sharedBandItem(library)) return null;
	const all = new Map<DeviceKind, { id: string; middle: number[]; half: number[] }>();
	for (const item of library.items) {
		const kind = library.kindOf(item);
		const drawn = library.drawnOnGraph.get(item.id);
		if (!isPreferenceBounds(item) || kind === null || all.has(kind) || !drawn?.upper || !drawn.lower) continue;
		const upper = hear(drawn.upper);
		const lower = hear(drawn.lower);
		all.set(kind, { id: item.id, middle: fillGaps(hear(drawn.values)), half: upper.map((value, index) => (value - lower[index]) / 2) });
	}
	const inUse = all.get(deviceMode.deviceKind);
	if (!inUse || all.size < 2) return null;
	const half = inUse.half.map((own, index) => {
		const known = [...all.values()].map((each) => each.half[index]).filter(Number.isFinite);
		return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : own;
	});
	return { id: inUse.id, upper: inUse.middle.map((middle, index) => middle + half[index]), lower: inUse.middle.map((middle, index) => middle - half[index]) };
}

/** The shared band as `drawn` has it, before hearing: the kind in use's middle, as wide as
 *  every kind's bounds are on average. For the EQ graph, which places its own lines. Null when
 *  the graph has no shared band. */
export function averageBandOf(library: Library, drawn: Map<string, { values: number[]; upper?: number[]; lower?: number[] }>): { item: LibraryItem; upper: number[]; lower: number[] } | null {
	const item = sharedBandItem(library);
	const own = item && drawn.get(item.id);
	if (!item || !own?.upper || !own.lower) return null;
	const halves: number[][] = [];
	const kinds = new Set<DeviceKind>();
	for (const each of library.items) {
		const kind = library.kindOf(each);
		const edges = drawn.get(each.id);
		if (!isPreferenceBounds(each) || kind === null || kinds.has(kind) || !edges?.upper || !edges.lower) continue;
		kinds.add(kind);
		const lower = edges.lower;
		halves.push(edges.upper.map((value, index) => (value - lower[index]) / 2));
	}
	const half = own.values.map((_, index) => {
		const known = halves.map((each) => each[index]).filter(Number.isFinite);
		return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : NaN;
	});
	return { item, upper: own.values.map((middle, index) => middle + half[index]), lower: own.values.map((middle, index) => middle - half[index]) };
}

/** What the shared band is called, since it's no one kind's bounds. */
export const SHARED_BAND_NAME = 'Average preference bounds';

/** Vs preference, the bounds drawn as the one shared band: the kind in use's, when every kind's
 *  bounds are on hand, a curve picked as flat or not. Undefined otherwise. */
export function sharedBandItem(library: Library): LibraryItem | undefined {
	if (!graphScale.versusPreference) return undefined;
	const kinds = new Set<DeviceKind>();
	let inUse: LibraryItem | undefined;
	for (const item of library.items) {
		const kind = library.kindOf(item);
		const drawn = library.drawnOnGraph.get(item.id);
		if (!isPreferenceBounds(item) || kind === null || !drawn?.upper || !drawn.lower) continue;
		kinds.add(kind);
		if (kind === deviceMode.deviceKind) inUse ??= item;
	}
	return kinds.size >= 2 ? inUse : undefined;
}

/** A curve's name as the graph shows it: the shared band goes by its own. */
export function shownName(item: LibraryItem, library: Library): string {
	return item === sharedBandItem(library) ? SHARED_BAND_NAME : item.name;
}

function isPreferenceBounds(item: LibraryItem): boolean {
	return item.kind === 'bounds' && item.catalogId !== null && !isEarId(item.catalogId);
}

/** The scene with its eased inputs: the flat reference, each curve's shape and each curve's
 *  look, any of which may be partway from one setting to the next. Shapes come in already
 *  heard. A preview's lines go through `hear`, the graphs' ear-shift smoothing, and its solid
 *  line comes in already heard. */
export function compareScene(library: Library, preview: ShownPreview | null, reference: number[], shapes: ReadonlyMap<string, number[]>, looks: ReadonlyMap<string, number[]>, hear: Hearing): Scene {
	const relative = (values: number[]) => keptFor(againstReference, values, reference, () => subtract(values, reference));
	const series: SceneSeries[] = [];
	const bands: Band[] = [];
	const shared = sharedBandItem(library);
	// Targets go first, so they're drawn under the curves measured against them.
	const isTarget = (item: LibraryItem) => item.target || item.id === library.eq.targetId;
	for (const item of [...library.items.filter(isTarget), ...library.items.filter((item) => !isTarget(item))]) {
		const [opacity, dash] = looks.get(item.id) ?? lookOf(item, library, preview?.backdrop ?? null);
		const hidden = opacity < HIDDEN_BELOW_OPACITY;
		const color = library.colorOf(item);
		const upper = shapes.get(edgeKey(item.id, 'upper'));
		const lower = shapes.get(edgeKey(item.id, 'lower'));
		if (upper && lower) {
			bands.push({ id: item.id, label: item === shared ? SHARED_BAND_NAME : item.name, upper: relative(upper), lower: relative(lower), color, hidden, opacity });
			continue;
		}
		const aimedAt = item.id === library.eq.targetId;
		series.push({ id: item.id, label: item.name, color, values: relative(shapes.get(item.id) ?? NOTHING), dash, width: aimedAt ? TARGET_WIDTH : LINE_WIDTH, hidden, opacity });
	}
	if (preview) series.push(...previewSeries(preview, (values) => relative(hear(values)), relative));
	return { series, bands };
}

/** A preview as each of its curves, with their average over them. Each curve is faint, and
 *  brighter the closer it keeps to the average, for how spread out the curves are. The measurement
 *  picked out takes the average's place. One curve on its own is drawn as a line, since adding
 *  it puts just that on the graph. */
function previewSeries({ name, curves, solid, appear, highlighted }: ShownPreview, drawnOf: Hearing, relative: (values: number[]) => number[]): SceneSeries[] {
	const solidStyle = { ...PREVIEW_AVERAGE, opacity: appear };
	const labelOf = (curve: PreviewCurve) => (curve.measurement === null ? curve.label : `${name}, ${curve.label}`);
	if (curves.curves.length === 1) {
		const [lone] = curves.curves;
		return [{ id: 'preview-lone', label: labelOf(lone), values: relative(solid), ...solidStyle }];
	}
	const drawn = curves.curves.map((curve) => drawnOf(curve.values));
	const average = relative(solid);
	// One odd curve, like an in-ear that didn't seal, would stretch the range far past the rest.
	const closenesses = keptFor(curveClosenesses, drawn[0], average, () => closenessesOf(drawn, average));
	const each: SceneSeries[] = curves.curves.map((curve, index) => ({
		id: `${PREVIEW_CURVE_ID}${index}`,
		label: labelOf(curve),
		values: drawn[index],
		...PREVIEW_CURVE,
		opacity: (FARTHEST_CURVE_OPACITY + (CLOSEST_CURVE_OPACITY - FARTHEST_CURVE_OPACITY) * closenesses[index]) * appear,
		fitsRange: false,
	}));
	const picked = curves.curves.find(({ measurement }) => measurement !== null && measurement === highlighted);
	const middle = picked
		? { id: `preview-${picked.measurement}`, label: labelOf(picked), values: average, ...solidStyle }
		: { id: 'preview-average', label: `${name} ${curves.middle ?? 'average'}`, values: average, ...solidStyle };
	return [...each, middle];
}

/** By a preview's first drawn curve, and its average. */
const curveClosenesses: Kept<number[]> = new WeakMap();

/** How close each curve keeps to the average, from 0 far off to 1 on it, by how many spreads
 *  it is away. */
function closenessesOf(drawn: number[][], average: number[]): number[] {
	const spreads = spreadsOf(drawn, average);
	return drawn.map((values) => {
		let total = 0;
		let count = 0;
		values.forEach((value, index) => {
			const away = (value - average[index]) / Math.max(spreads[index], MIN_SPREAD_DB);
			if (Number.isFinite(away)) {
				total += away * away;
				count++;
			}
		});
		const distance = count ? Math.sqrt(total / count) / CURVE_FADE_SPREADS : Infinity;
		return Math.exp(-(distance * distance));
	});
}

/** How spread out the curves are around the average at each frequency, as the root mean
 *  square of how far each is from it, in dB. */
function spreadsOf(drawn: number[][], average: number[]): number[] {
	return average.map((middle, index) => {
		let total = 0;
		let count = 0;
		for (const values of drawn) {
			const gap = values[index] - middle;
			if (Number.isFinite(gap)) {
				total += gap * gap;
				count++;
			}
		}
		return count ? Math.sqrt(total / count) : NaN;
	});
}

/** Results kept by the curve they came from, and what it was compared with. The scene is built
 *  again on every frame of a fade, and handing the graph the same arrays lets it keep each
 *  curve's shape on the GPU rather than send hundreds of curves again. */
type Kept<Result> = WeakMap<number[], { other: number[]; result: Result }>;
const againstReference: Kept<number[]> = new WeakMap();

function keptFor<Result>(kept: Kept<Result>, values: number[], other: number[], work: () => Result): Result {
	const found = kept.get(values);
	if (found?.other === other) return found.result;
	const result = work();
	kept.set(values, { other, result });
	return result;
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
