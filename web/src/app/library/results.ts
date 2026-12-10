// What the library dock lists for a query: products grouped under their brand, then targets,
// bounds and DF curves. With nothing typed, it lists every brand, most products first.

import { nameMatch, search, WORD_START_MATCH, type CatalogEntry, type EntryKind } from '../../lib/catalog';
import { BRAND_PERCENTILES } from '../../lib/brandPercentiles';
import type { MeasurementDb, ProductSummary } from '../../lib/database.svelte';
import { DEVICE_KINDS, type DeviceMode } from '../../lib/deviceMode.svelte';
import type { DeviceKind, HeadphoneKind } from '../../lib/types';

/** Products found per query. Brands the query names list all their products on top. */
export const PRODUCT_LIMIT = 60;
const ENTRY_LIMIT = 12;
/** A query names at most this many brands. */
const MAX_NAMED_BRANDS = 3;

export interface BrandGroup {
	brand: string;
	/** Every product of the brand when it's listed whole, or just the ones the query found. */
	products: ProductSummary[];
	/** How many products the brand has in all. */
	total: number;
}

export interface EntrySection {
	kind: Exclude<EntryKind, 'measurement'>;
	label: string;
	entries: CatalogEntry[];
}

const ENTRY_SECTIONS: { kind: EntrySection['kind']; label: string }[] = [
	{ kind: 'target', label: 'Targets' },
	{ kind: 'bounds', label: 'Bounds' },
	{ kind: 'compensation', label: 'DF curves' },
	{ kind: 'ear', label: 'Ear responses' },
];

/** The search's entries for a kind of headphone, without ear responses, which have no DF. Raw,
 *  with no kind, keeps only the static index's own. */
/** What a mode's search can find: a kind of headphone's own entries and the ones for any, room
 *  targets for speakers, and everything else without a kind for raw. */
export function entriesForKind(entries: CatalogEntry[], mode: DeviceMode): CatalogEntry[] {
	const kind = DEVICE_KINDS[mode];
	if (mode === 'speakers') return entries.filter((entry) => entry.roomTarget !== undefined);
	return entries.filter((entry) =>
		kind
			? (entry.deviceKind ?? kind) === kind && entry.kind !== 'ear' && entry.roomTarget === undefined
			: entry.deviceKind === undefined && entry.databaseTarget === undefined && entry.kind !== 'compensation' && entry.roomTarget === undefined,
	);
}

/** Every brand, most products first, then best sound percentile, then A to Z, with its products
 *  listed once it's opened. Among brands of one size, those with no percentile go last. */
export function allBrands(database: MeasurementDb, kind: HeadphoneKind): BrandGroup[] {
	const percentiles = BRAND_PERCENTILES[kind];
	return database
		.brands(kind)
		.map((brand) => ({ brand: brand.brand, products: [], total: brand.products }))
		.sort((a, b) => b.total - a.total || (percentiles[b.brand] ?? -1) - (percentiles[a.brand] ?? -1));
}

export function productGroups(database: MeasurementDb, text: string, kind: DeviceKind): BrandGroup[] {
	const brands = database.brands(kind);
	const named = brands
		.map((brand) => ({ brand, match: nameMatch(brand.brand, text) }))
		.filter(({ match }) => match >= WORD_START_MATCH)
		.sort((a, b) => b.match - a.match || a.brand.brand.length - b.brand.brand.length)
		.slice(0, MAX_NAMED_BRANDS)
		.map(({ brand }) => brand);
	const groups: BrandGroup[] = named.map((brand) => ({ brand: brand.brand, products: [...database.brandProducts(brand.brand, kind)], total: brand.products }));
	const totals = new Map(brands.map((brand) => [brand.brand, brand.products]));
	for (const product of database.search(text, PRODUCT_LIMIT, kind)) {
		if (named.some((brand) => brand.brand === product.brand)) continue;
		let group = groups.find((each) => each.brand === product.brand);
		if (!group) {
			group = { brand: product.brand, products: [], total: totals.get(product.brand) ?? 0 };
			groups.push(group);
		}
		group.products.push(product);
	}
	return groups;
}

export function entrySections(entries: CatalogEntry[], text: string): EntrySection[] {
	return ENTRY_SECTIONS.map(({ kind, label }) => ({ kind, label, entries: search(entries, text, kind).slice(0, ENTRY_LIMIT) })).filter(
		(section) => section.entries.length > 0,
	);
}

/** Products of another kind that a query finds, and the mode that lists them. */
export interface OtherMatch {
	mode: DeviceMode;
	count: number;
}

export const MODE_OF_KIND: Record<DeviceKind, DeviceMode> = { over_ear: 'headphones', iem: 'iem', speaker: 'speakers' };

/** The other kinds of product the query finds, most matches first. */
export function otherMatches(database: MeasurementDb, text: string, current: DeviceKind | null): OtherMatch[] {
	const kinds = (Object.keys(MODE_OF_KIND) as DeviceKind[]).filter((kind) => kind !== current);
	return kinds
		.map((kind) => ({ mode: MODE_OF_KIND[kind], count: database.search(text, PRODUCT_LIMIT, kind).length }))
		.filter((match) => match.count > 0)
		.sort((a, b) => b.count - a.count);
}
