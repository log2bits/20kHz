// What the library dock lists for a query: products grouped under their brand, then targets,
// bounds and DF curves. With nothing typed, it lists every brand, most products first.

import { nameMatch, search, WORD_START_MATCH, type CatalogEntry, type EntryKind } from '../../lib/catalog';
import { BRAND_PERCENTILES } from '../../lib/brandPercentiles';
import type { MeasurementDb, ProductSummary } from '../../lib/database.svelte';
import { DEVICE_KINDS, type DeviceMode } from '../../lib/deviceMode.svelte';
import type { DeviceKind, HeadphoneKind } from '../../lib/types';
import { CONTROL, GAP } from '../ui/geometry';

/** Products found per query. Brands the query names list all their products on top. */
/** A brand row's height and the gap under it, as the kit's .list-row and .stack set them. Lists
 *  build a screenful of these at a time. */
export const BRAND_ROW_PX = CONTROL + GAP;

export const PRODUCT_LIMIT = 60;
const ENTRY_LIMIT = 12;
/** A query names at most this many brands. */
const MAX_NAMED_BRANDS = 3;

export interface BrandGroup {
	brand: string;
	/** Every product of the brand when it's listed whole, or just the ones the query found. */
	products: ProductSummary[];
	/** How many products the brand has in all, of every kind. */
	total: number;
	/** The kinds it makes, most products first. Its average is of one kind, the first unless
	 *  the graph shows only another. */
	kinds: HeadphoneKind[];
}

/** The kinds the database has products of. */
export { PRODUCT_KINDS } from '../../lib/averages';
import { PRODUCT_KINDS } from '../../lib/averages';
/** The kind of headphone a product's category names. */
export const KIND_OF_CATEGORY: Record<ProductSummary['category'], HeadphoneKind> = { headphones: 'over_ear', iem: 'iem' };

interface MergedBrand {
	brand: string;
	total: number;
	kinds: HeadphoneKind[];
	counts: Map<HeadphoneKind, number>;
	percentile: number;
}

/** The brands as one kind's list shows them: only those that make it, counting only its products.
 *  With every kind shown, each brand once with all of them. */
function brandsFor(database: MeasurementDb, kinds: readonly HeadphoneKind[]): MergedBrand[] {
	return mergedBrands(database).flatMap((brand) => {
		const shown = brand.kinds.filter((kind) => kinds.includes(kind));
		if (shown.length === 0) return [];
		if (shown.length === brand.kinds.length) return [brand];
		const total = shown.reduce((sum, kind) => sum + (brand.counts.get(kind) ?? 0), 0);
		const percentile = Math.max(...shown.map((kind) => BRAND_PERCENTILES[kind][brand.brand] ?? -1));
		return [{ ...brand, kinds: shown, total, percentile }];
	});
}

/** Every brand once, with its products of every kind counted together. Kept per database,
 *  since browsing and every search ask for it. */
const merged = new WeakMap<MeasurementDb, MergedBrand[]>();
function mergedBrands(database: MeasurementDb): MergedBrand[] {
	const kept = merged.get(database);
	if (kept && kept.length > 0) return kept;
	const result = mergeBrands(database);
	merged.set(database, result);
	return result;
}

function mergeBrands(database: MeasurementDb): MergedBrand[] {
	const byName = new Map<string, { brand: string; counts: Map<HeadphoneKind, number>; percentile: number }>();
	for (const kind of PRODUCT_KINDS) {
		for (const { brand, products } of database.brands(kind)) {
			const merged = byName.get(brand) ?? { brand, counts: new Map(), percentile: -1 };
			merged.counts.set(kind, products);
			merged.percentile = Math.max(merged.percentile, BRAND_PERCENTILES[kind][brand] ?? -1);
			byName.set(brand, merged);
		}
	}
	return [...byName.values()].map(({ brand, counts, percentile }) => ({
		brand,
		total: [...counts.values()].reduce((sum, count) => sum + count, 0),
		kinds: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([kind]) => kind),
		counts,
		percentile: BRAND_PERCENTILES.all[brand] ?? percentile,
	}));
}

/** Every product of a brand, of every kind it makes. */
export function brandProductsOfEveryKind(database: MeasurementDb, brand: string, kinds: HeadphoneKind[]): ProductSummary[] {
	return kinds.flatMap((kind) => database.brandProducts(brand, kind));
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

/** What a mode's search can find: a kind of headphone's own entries and the ones for any,
 *  without ear responses, which have no DF, or room targets for speakers. */
export function entriesForKind(entries: CatalogEntry[], mode: DeviceMode): CatalogEntry[] {
	const kind = DEVICE_KINDS[mode];
	if (mode === 'speakers') return entries.filter((entry) => entry.roomTarget !== undefined);
	return entries.filter((entry) => (entry.deviceKind ?? kind) === kind && entry.kind !== 'ear' && entry.roomTarget === undefined);
}

/** Every brand, of every kind, most products first, then best sound percentile, then A to Z,
 *  with its products listed once it's opened. Among brands of one size, those with no
 *  percentile go last. */
export function allBrands(database: MeasurementDb, kinds: readonly HeadphoneKind[] = PRODUCT_KINDS): BrandGroup[] {
	return brandsFor(database, kinds)
		.sort((a, b) => b.total - a.total || b.percentile - a.percentile)
		.map(({ brand, total, kinds }) => ({ brand, products: [], total, kinds }));
}

/** What a query finds among `kinds`: brands it names, with all their products, then the
 *  products it matches under their brands. */
export function productGroups(database: MeasurementDb, text: string, kinds: readonly HeadphoneKind[] = PRODUCT_KINDS): BrandGroup[] {
	const brands = brandsFor(database, kinds);
	const named = brands
		.map((brand) => ({ brand, match: nameMatch(brand.brand, text) }))
		.filter(({ match }) => match >= WORD_START_MATCH)
		.sort((a, b) => b.match - a.match || a.brand.brand.length - b.brand.brand.length)
		.slice(0, MAX_NAMED_BRANDS)
		.map(({ brand }) => brand);
	const groups: BrandGroup[] = named.map(({ brand, total, kinds }) => ({ brand, products: brandProductsOfEveryKind(database, brand, kinds), total, kinds }));
	const byName = new Map(brands.map((brand) => [brand.brand, brand]));
	const kind = kinds.length === 1 ? kinds[0] : null;
	for (const product of database.search(text, PRODUCT_LIMIT, kind)) {
		if (named.some((brand) => brand.brand === product.brand)) continue;
		let group = groups.find((each) => each.brand === product.brand);
		if (!group) {
			const merged = byName.get(product.brand);
			group = { brand: product.brand, products: [], total: merged?.total ?? 0, kinds: merged?.kinds ?? [KIND_OF_CATEGORY[product.category]] };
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


export const MODE_OF_KIND: Record<DeviceKind, DeviceMode> = { over_ear: 'headphones', iem: 'iem', speaker: 'speakers' };


