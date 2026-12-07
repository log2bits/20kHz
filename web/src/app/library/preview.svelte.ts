// What the search is previewing on the graph: the product under the pointer, every one of its
// measurements and their average, and which measurement row the pointer is on.

import type { ProductDetail } from '../../lib/database.svelte';
import type { ProductPreview, Sources } from '../../lib/sources.svelte';

export type PreviewBackdrop = 'dim' | 'hide';

export class Preview {
	/** The product being previewed, once its curves are in. */
	shown = $state.raw<{ product: ProductDetail; curves: ProductPreview } | null>(null);
	/** The measurement row under the pointer, drawn picked out from the rest. */
	highlighted = $state<number | null>(null);
	/** What happens to the curves already on the graph during a preview. */
	backdrop = $state<PreviewBackdrop>('dim');

	/** The product under the pointer, which may not be the one loading. */
	#wanted: ProductDetail | null = null;
	#loading = false;

	constructor(private sources: Sources) {}

	/** Starts loading the product's curves right away. While one product loads, only the
	 *  latest one hovered waits its turn, so a fast sweep down the list doesn't pile up loads. */
	hover(product: ProductDetail, measurement: number | null = null): void {
		this.highlighted = measurement;
		if (this.#wanted?.product === product.product) return;
		this.#wanted = product;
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
		while (this.#wanted && this.shown?.product.product !== this.#wanted.product) {
			const product = this.#wanted;
			try {
				const curves = await this.sources.previewOf(product);
				if (this.#wanted?.product === product.product) this.shown = { product, curves };
			} catch {
				// A curve file that didn't load just means no preview. Adding it shows the error.
				if (this.#wanted?.product !== product.product) continue;
				this.shown = null;
				break;
			}
		}
		this.#loading = false;
	}
}
