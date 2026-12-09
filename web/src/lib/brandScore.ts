// A brand is as good as its best products, since those are the ones worth buying. Its score and
// its card's tone both come from its top quarter of products.

/** The share of a brand's products, best first, that its score and tone come from. */
const BEST_SHARE = 0.25;

/** The best quarter of `items` by `score`, higher first, and at least one. */
export function bestQuarter<T>(items: readonly T[], score: (item: T) => number): T[] {
	return [...items].sort((a, b) => score(b) - score(a)).slice(0, Math.max(1, Math.round(BEST_SHARE * items.length)));
}
