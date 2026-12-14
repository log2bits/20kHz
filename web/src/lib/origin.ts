// Where a curve on the graph came from. It's how the library list knows what's on the graph,
// how gear points back at a product or file, and how a curve is made again as another kind.

import type { HeadphoneKind } from './types';

export type ItemOrigin =
	/** One database measurement. */
	| { from: 'measurement'; measurement: number }
	/** A product's average. `as` is the kind it's drawn as when that isn't what the database
	 *  files it as. */
	| { from: 'product'; product: number; as: HeadphoneKind | null }
	/** A brand's average, of one kind or across every kind it makes. */
	| { from: 'brand'; brand: string; kind: HeadphoneKind | 'all' }
	/** One of your files. */
	| { from: 'file'; file: string }
	/** Anything else from the library list, like a target, bounds, a DF or an ear, by its id. */
	| { from: 'entry'; entry: string };

/** The id the library list has for it, so its row shows it's on the graph. Keys are kept in
 *  presets, so their spelling stays put. */
export function originKey(origin: ItemOrigin): string;
export function originKey(origin: ItemOrigin | null): string | null;
export function originKey(origin: ItemOrigin | null): string | null {
	if (!origin) return null;
	switch (origin.from) {
		case 'measurement':
			return `db-${origin.measurement}`;
		case 'product':
			return `product-${origin.product}`;
		case 'brand':
			return `brand-${origin.kind}-${origin.brand}`;
		case 'file':
			return `file-${origin.file}`;
		case 'entry':
			return origin.entry;
	}
}

export const measurementOrigin = (measurement: number): ItemOrigin => ({ from: 'measurement', measurement });
export const productOrigin = (product: number, as: HeadphoneKind | null = null): ItemOrigin => ({ from: 'product', product, as });
export const brandOrigin = (brand: string, kind: HeadphoneKind | 'all'): ItemOrigin => ({ from: 'brand', brand, kind });
export const fileOrigin = (file: string): ItemOrigin => ({ from: 'file', file });
export const entryOrigin = (entry: string): ItemOrigin => ({ from: 'entry', entry });

/** The database measurement it is, if it's one. */
export function measurementOf(origin: ItemOrigin | null): number | null {
	return origin?.from === 'measurement' ? origin.measurement : null;
}

/** The product whose average it is, if it's one. */
export function productOf(origin: ItemOrigin | null): number | null {
	return origin?.from === 'product' ? origin.product : null;
}

/** The file of yours it is, if it's one. */
export function fileIdOf(origin: ItemOrigin | null): string | null {
	return origin?.from === 'file' ? origin.file : null;
}
