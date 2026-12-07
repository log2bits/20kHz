// What the search is previewing on the graph: the product or brand under the pointer, as its
// average and the band its curves span, and which measurement row the pointer is on.

import { productName, type ProductDetail } from '../../lib/database.svelte';
import type { AveragePreview } from '../../lib/averages';
import type { Sources } from '../../lib/sources.svelte';
import type { DeviceKind } from '../../lib/types';

export type PreviewBackdrop = 'dim' | 'hide';

/** Something the search can preview: a product or a whole brand. */
export interface PreviewTarget {
	key: string;
	name: string;
	/** Who measured each of a product's measurements, to name the one picked out. */
	measurers: Map<number, string>;
	load: () => Promise<AveragePreview>;
}

export function productKey(product: number): string {
	return `product-${product}`;
}

export function brandKey(brand: string): string {
	return `brand-${brand}`;
}

export class Preview {
	/** What's being previewed, once its curves are in. */
	shown = $state.raw<{ target: PreviewTarget; curves: AveragePreview } | null>(null);
	/** The measurement row under the pointer, drawn picked out from the rest. */
	highlighted = $state<number | null>(null);
	/** What happens to the curves already on the graph during a preview. */
	backdrop = $state<PreviewBackdrop>('dim');

	/** What's under the pointer, which may not be what's loading. */
	#wanted: PreviewTarget | null = null;
	#loading = false;

	constructor(private sources: Sources) {}

	hoverProduct(product: ProductDetail, measurement: number | null = null): void {
		const measurers = new Map(product.measurement_list.map((info) => [info.measurement, info.measurer || info.site]));
		this.hover({ key: productKey(product.product), name: productName(product), measurers, load: () => this.sources.averages.productPreview(product) }, measurement);
	}

	hoverBrand(brand: string, kind: DeviceKind): void {
		this.hover({ key: brandKey(brand), name: brand, measurers: new Map(), load: () => this.sources.averages.brandPreview(brand, kind) });
	}

	/** Starts loading right away. While one loads, only the latest one hovered waits its turn,
	 *  so a fast sweep down the list doesn't pile up loads. */
	private hover(target: PreviewTarget, measurement: number | null = null): void {
		this.highlighted = measurement;
		if (this.#wanted?.key === target.key) return;
		this.#wanted = target;
		void this.#loadWanted();
	}

	clear(): void {
		this.#wanted = null;
		this.highlighted = null;
		this.shown = null;
	}

	async #loadWanted(): Promise<void> {
		if (this.#loading) return;
		this.#loading = true;
		let loaded: string | null = null;
		while (this.#wanted && this.#wanted.key !== loaded) {
			const target = this.#wanted;
			loaded = target.key;
			try {
				const curves = await target.load();
				// Something with no curve that can be drawn has nothing to preview.
				const drawable = curves.measurements.length > 0 || curves.average !== null;
				if (this.#wanted?.key === target.key) this.shown = drawable ? { target, curves } : null;
			} catch {
				// A curve file that didn't load just means no preview. Adding it shows the error.
				if (this.#wanted?.key === target.key) this.shown = null;
			}
		}
		this.#loading = false;
	}
}
