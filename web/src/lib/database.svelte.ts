// The packed headphone measurement database built by eq-db-pack. The catalog and shapes load
// with the app, so search and similar products work right away. The 5.4 MB curve file loads
// the first time someone adds a measurement.

import { MeasurementDatabase } from '../wasm/eq_wasm.js';
import type { Curve } from './types';

const DATABASE_URL = `${import.meta.env.BASE_URL}db/`;
const CATALOG_FILE = 'catalog.json.zst';
const SHAPES_FILE = 'shapes.bin.zst';
const CURVES_FILE = 'curves.bin';

export type ProductCategory = 'iem' | 'earbuds' | 'headphones';
/** How a site's curves were compensated for similarity. */
export type Compensation = 'target' | 'estimated' | 'none';

export interface ProductSummary {
	product: number;
	family: number;
	brand: string;
	model: string;
	variant: string;
	category: ProductCategory;
	measurements: number;
}

export interface SimilarProduct extends ProductSummary {
	distance_db: number;
}

export interface MeasurementInfo {
	measurement: number;
	site: string;
	site_url: string;
	compensation: Compensation;
	measurer: string;
	/** The rig's name, like "B&K 5128" or "Unknown". */
	rig: string;
	sample: string;
	/** The name as the source wrote it. */
	label: string;
	url: string;
	left: boolean;
	right: boolean;
}

export interface ProductDetail extends ProductSummary {
	measurement_list: MeasurementInfo[];
}

export interface DatabaseTarget {
	target: number;
	name: string;
	kind: 'curve' | 'bounds';
	category: ProductCategory;
	credit: string;
	url?: string;
	dev_only?: boolean;
}

export interface Totals {
	products: number;
	measurements: number;
	sites: number;
	measurers: number;
}

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
	iem: 'IEM',
	earbuds: 'Earbuds',
	headphones: 'Headphones',
};

export function productName(product: ProductSummary): string {
	const name = `${product.brand} ${product.model}`;
	return product.variant ? `${name} (${product.variant})` : name;
}

type Status = 'loading' | 'ready' | 'missing' | 'error';

async function fetchBytes(name: string): Promise<Uint8Array | null> {
	const response = await fetch(DATABASE_URL + name);
	if (!response.ok) return null;
	return new Uint8Array(await response.arrayBuffer());
}

export class MeasurementDb {
	status = $state<Status>('loading');
	totals = $state<Totals | null>(null);
	/** Targets and bounds. Dev-only ones, which can't ship yet, only show on the dev server. */
	targets = $state.raw<DatabaseTarget[]>([]);
	error = $state('');
	private database: MeasurementDatabase | null = null;
	private curvesLoading: Promise<void> | null = null;

	/** Call once the wasm core is loaded. A missing database leaves search to the other entries. */
	async load(): Promise<void> {
		try {
			const [catalog, shapes] = await Promise.all([fetchBytes(CATALOG_FILE), fetchBytes(SHAPES_FILE)]);
			if (!catalog || !shapes) {
				this.status = 'missing';
				return;
			}
			this.database = new MeasurementDatabase(catalog, shapes);
			this.totals = JSON.parse(this.database.totals());
			const targets: DatabaseTarget[] = JSON.parse(this.database.targets());
			this.targets = targets.filter((target) => import.meta.env.DEV || !target.dev_only);
			this.status = 'ready';
		} catch (error) {
			this.error = String(error);
			this.status = 'error';
		}
	}

	/** An empty query lists every product, most measured first. */
	search(query: string, limit: number): ProductSummary[] {
		if (!this.database) return [];
		return JSON.parse(this.database.search(query, limit));
	}

	product(product: number): ProductDetail | null {
		return this.database ? JSON.parse(this.database.product(product)) : null;
	}

	similar(product: number, count: number): SimilarProduct[] {
		return this.database ? JSON.parse(this.database.similar(product, count)) : [];
	}

	/** Products of `category` closest to a compensated curve, like one drawn in the app. */
	similarToCurve(frequencies: number[], values: number[], category: ProductCategory, count: number, skipMeasurement?: number): SimilarProduct[] {
		if (!this.database) return [];
		const real = values.map((value, index) => [frequencies[index], value]).filter(([, value]) => Number.isFinite(value));
		if (real.length < 2) return [];
		const json = this.database.similar_to_curve(
			Float64Array.from(real, ([frequency]) => frequency),
			Float64Array.from(real, ([, value]) => value),
			category,
			count,
			skipMeasurement,
		);
		return JSON.parse(json);
	}

	/** One measurement's left and right curves, fetching the curve file the first time. */
	async curves(measurement: number): Promise<Curve[]> {
		const database = await this.withCurves();
		const channels: { left: Curve | null; right: Curve | null } = JSON.parse(database.curves(measurement));
		return [channels.left, channels.right].filter((curve): curve is Curve => curve !== null);
	}

	/** A target's curve, or bounds' upper then lower. */
	async targetCurves(target: number): Promise<Curve[]> {
		const database = await this.withCurves();
		return JSON.parse(database.target_curves(target));
	}

	private async withCurves(): Promise<MeasurementDatabase> {
		const database = this.database;
		if (!database) throw new Error("The measurement database isn't loaded");
		this.curvesLoading ??= fetchBytes(CURVES_FILE).then((bytes) => {
			if (!bytes) throw new Error("Couldn't load the measurement curves");
			database.attach_curves(bytes);
		});
		try {
			await this.curvesLoading;
		} catch (error) {
			this.curvesLoading = null;
			throw error;
		}
		return database;
	}
}
