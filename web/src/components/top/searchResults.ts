// What the search box lists. Each tab holds one kind of thing, and a query opens the tab with
// the best match, judged by names alone so products, brands and entries compare fairly.

import { nameMatch, search, WORD_START_MATCH, type CatalogEntry, type EntryKind } from '../../lib/catalog';
import { productName, type BrandSummary, type MeasurementDb, type ProductSummary } from '../../lib/database.svelte';
import type { DeviceKind } from '../../lib/types';

export const PRODUCTS = 'products';
/** Database products and brands, or one kind of entry. */
export type SearchTab = typeof PRODUCTS | Exclude<EntryKind, 'measurement'>;
const TAB_ORDER: SearchTab[] = [PRODUCTS, 'target', 'bounds', 'compensation', 'ear'];
const ENTRY_TAB_LABELS = { target: 'Targets', bounds: 'Bounds', compensation: 'DF', ear: 'Ears' };
export const PRODUCT_PLURALS: Record<DeviceKind, string> = { iem: 'IEMs', over_ear: 'headphones' };
/** A tab is judged by this many of its top results. */
const JUDGED_RESULTS = 10;
/** A query names a brand when each of its words starts a word of the brand. At most this many
 *  brands show above the products. */
const MAX_BRAND_ROWS = 3;

export type Result =
	| { type: 'brand'; id: string; brand: BrandSummary }
	| { type: 'product'; id: string; product: ProductSummary }
	| { type: 'entry'; id: string; entry: CatalogEntry };

export interface SearchSources {
	database: MeasurementDb;
	/** The search's entries for the device mode. */
	entries: CatalogEntry[];
	/** The kind of headphone searched for. Null for raw, which leaves the database out. */
	deviceKind: DeviceKind | null;
}

export const productRow = (product: ProductSummary): Result => ({ type: 'product', id: `product-${product.product}`, product });
const entryRow = (entry: CatalogEntry): Result => ({ type: 'entry', id: entry.id, entry });
const brandRow = (brand: BrandSummary): Result => ({ type: 'brand', id: `brand-${brand.brand}`, brand });

/** The tabs worth showing. Speakers only get the entry tabs that have something in them. */
export function tabsFor({ entries, deviceKind }: SearchSources): { value: SearchTab; label: string }[] {
	return TAB_ORDER.filter((tab) => (deviceKind ? tab !== 'ear' : tab !== PRODUCTS && tab !== 'compensation' && entries.some((entry) => entry.kind === tab))).map((tab) => ({
		value: tab,
		label: tab === PRODUCTS ? (deviceKind === 'iem' ? 'IEMs' : 'Headphones') : ENTRY_TAB_LABELS[tab],
	}));
}

/** Up to `count` results in one tab. With nothing typed, the products tab lists every brand A
 *  to Z. A query lists the brands it names, then the products it finds. */
export function resultsFor(tab: SearchTab, text: string, count: number, { database, entries, deviceKind }: SearchSources): Result[] {
	if (tab !== PRODUCTS) return search(entries, text, tab).slice(0, count).map(entryRow);
	if (!deviceKind) return [];
	const brands = database.brands(deviceKind);
	if (!text.trim()) return brands.slice(0, count).map(brandRow);
	const named = brands
		.map((brand) => ({ brand, match: nameMatch(brand.brand, text) }))
		.filter(({ match }) => match >= WORD_START_MATCH)
		.sort((a, b) => b.match - a.match || a.brand.brand.length - b.brand.brand.length)
		.slice(0, MAX_BRAND_ROWS)
		.map(({ brand }) => brand);
	const products = database.search(text, count, deviceKind).map(productRow);
	const bundled = search(entries, text, 'measurement').slice(0, count).map(entryRow);
	return [...named.map(brandRow), ...products, ...bundled];
}

export function resultName(result: Result): string {
	if (result.type === 'brand') return result.brand.brand;
	return result.type === 'product' ? productName(result.product) : result.entry.name;
}

/** The tab whose top results match `text` best. Ties go to the earlier tab. */
export function bestTab(tabs: SearchTab[], text: string, sources: SearchSources): SearchTab | null {
	let best: { tab: SearchTab; match: number } | null = null;
	for (const tab of tabs) {
		const found = resultsFor(tab, text, JUDGED_RESULTS, sources);
		if (found.length === 0) continue;
		const match = Math.max(...found.map((result) => nameMatch(resultName(result), text)));
		if (!best || match > best.match) best = { tab, match };
	}
	return best?.tab ?? null;
}
