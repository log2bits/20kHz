// What the app can say about a curve on the graph: its sound percentile, its tone and where it's
// from. The curve table and Compare's hover cards both show these.

import { deviceMode } from '../../lib/deviceMode.svelte';
import { plural } from '../../lib/numberText';
import { isHeadphoneKind, type DeviceKind, type HeadphoneKind } from '../../lib/types';
import type { Library, LibraryItem } from '../../lib/library.svelte';
import type { Sources } from '../../lib/sources.svelte';
import type { ToneCurve } from '../../lib/soundPercentile';

export const NO_VALUE = '-';

/** The curve with its DF off and its kind, when it can be scored. Scores rank headphones against
 *  what people prefer, which says nothing about speakers in a room, bounds or a curve still
 *  waiting for its DF. */
export function scoredValuesOf(library: Library, item: LibraryItem): { values: number[]; kind: HeadphoneKind } | null {
	if (deviceMode.current === 'speakers' || item.kind === 'bounds' || library.needsDf(item)) return null;
	const values = library.compensatedValuesOf(item);
	const kind = library.likelyKindOf(item);
	return values && isHeadphoneKind(kind) ? { values, kind } : null;
}

export function percentileOf(library: Library, sources: Sources, item: LibraryItem): number | null {
	const scored = scoredValuesOf(library, item);
	return scored ? sources.scores.ofCurve(scored.values, scored.kind) : null;
}

export function toneOf(library: Library, sources: Sources, item: LibraryItem): ToneCurve | null {
	const scored = scoredValuesOf(library, item);
	return scored ? sources.scores.toneOf(scored.values, scored.kind) : null;
}

/** Where a curve comes from: an average's size, an expression, a site, or "Your file". */
export function sourceOf(item: LibraryItem): string {
	if (item.kind === 'expression') return item.expression;
	if (item.average) return item.average.products === null ? `Average of ${plural(item.average.measurements, 'measurement')}` : `Average of ${plural(item.average.products, 'product')}`;
	const meta = (item.kind === 'curve' ? item.source : item.upper).curve.meta;
	// Curves made here, measured or traced, say where from. A file says nothing.
	if (item.origin === null || item.origin.from === 'file') return meta.source || 'Your file';
	return meta.measurer || item.link?.label || meta.source || NO_VALUE;
}

/** A curve's kind, as a row says it when the mode shown leaves it out. */
export const KIND_TAGS: Record<DeviceKind, string> = { iem: 'In-ear', over_ear: 'Over-ear', speaker: 'Speaker' };
