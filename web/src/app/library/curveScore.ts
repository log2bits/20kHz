// What a hover card says about how one of your curves sounds: its sound percentile, the
// products it's ranked among, and its tone. A file on the graph is ranked as the graph draws it,
// with the DF picked there. Off the graph it's ranked with the DF its shape suggests.

import { MODE_WORDS } from './modeWords';
import { MODE_OF_KIND } from './results';
import { scoredValuesOf } from '../graph/curveFacts';
import type { Library, LibraryItem } from '../../lib/library.svelte';
import type { LoadedCurve } from '../../lib/loading';
import type { Sources } from '../../lib/sources.svelte';
import type { ToneCurve } from '../../lib/soundPercentile';

export interface CardScore {
	/** Undefined while it's being ranked. One that can't be ranked has no score at all. */
	percentile: number | undefined;
	/** What it's ranked among, like "headphones". */
	products: string;
	tone: () => Promise<ToneCurve | null>;
}

/** A curve of yours, from the graph when it's there. Null when it can't be ranked. */
export function curveScore(library: Library, sources: Sources, source: LoadedCurve, onGraph: LibraryItem | undefined): CardScore | null {
	const scored = onGraph ? scoredValuesOf(library, onGraph) : sources.scoredValuesOf(source);
	if (!scored) return null;
	const percentile = sources.scores.ofCurve(scored.values, scored.kind);
	if (percentile === null) return null;
	return { percentile, products: MODE_WORDS[MODE_OF_KIND[scored.kind]].products, tone: () => Promise.resolve(sources.scores.toneOf(scored.values, scored.kind)) };
}

/** A database product, from the average its Library row ranks. */
export function productScore(sources: Sources, product: number): CardScore | null {
	const detail = sources.database.status === 'ready' ? sources.database.product(product) : null;
	if (!detail) return null;
	const percentile = sources.scores.ofProduct(detail);
	if (percentile === null) return null;
	return { percentile, products: MODE_WORDS[detail.category].products, tone: () => sources.scores.productTone(detail) };
}
