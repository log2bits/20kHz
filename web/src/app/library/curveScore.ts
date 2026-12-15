// What a hover card says about how one of your curves sounds: its sound percentile, the
// products it's ranked among, and its tone. A file on the graph is ranked as the graph draws it,
// with the DF picked there. Off the graph it's ranked with the DF its shape suggests.

import { MODE_WORDS } from './modeWords';
import { MODE_OF_KIND } from './results';
import { scoredValuesOf } from '../graph/curveFacts';
import { deviceMode } from '../../lib/deviceMode.svelte';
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

/** A ranking, or why there isn't one, as a hover card says it. */
export interface CurveRank {
	score: CardScore | null;
	unranked: string;
}

/** A curve of yours, from the graph when it's there. */
export function curveScore(library: Library, sources: Sources, source: LoadedCurve, onGraph: LibraryItem | undefined): CurveRank {
	const scored = onGraph ? scoredOnGraph(library, onGraph) : sources.scoredValuesOf(source);
	if (typeof scored === 'string') return { score: null, unranked: scored };
	const percentile = sources.scores.ofCurve(scored.values, scored.kind);
	if (percentile === null) return { score: null, unranked: sources.database.status === 'ready' ? 'It has no values between 20 Hz and 20 kHz to rank.' : 'Still loading the database to rank it against.' };
	const score = { percentile, products: MODE_WORDS[MODE_OF_KIND[scored.kind]].products, tone: () => Promise.resolve(sources.scores.toneOf(scored.values, scored.kind)) };
	return { score, unranked: '' };
}

/** A curve on the graph as it's ranked, or why it can't be. */
function scoredOnGraph(library: Library, item: LibraryItem): NonNullable<ReturnType<typeof scoredValuesOf>> | string {
	if (deviceMode.current === 'speakers') return 'Raw draws curves as measured, so nothing is ranked there.';
	if (library.needsDf(item)) return 'It needs a DF first. Pick one in its settings.';
	return scoredValuesOf(library, item) ?? "It's set as a speaker's curve, and only headphones and in-ears are ranked. Pick Headphone or In-ear in its settings.";
}

/** A database product, from the average its Library row ranks. */
export function productScore(sources: Sources, product: number): CardScore | null {
	const detail = sources.database.status === 'ready' ? sources.database.product(product) : null;
	if (!detail) return null;
	const percentile = sources.scores.ofProduct(detail);
	if (percentile === null) return null;
	return { percentile, products: MODE_WORDS[detail.category].products, tone: () => sources.scores.productTone(detail) };
}
