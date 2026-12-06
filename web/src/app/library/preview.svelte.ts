// What the search is previewing on the graph: the product under the pointer, every one of its
// measurements and their average, and which measurement row the pointer is on.

import type { ProductDetail } from '../../lib/database.svelte';
import type { ProductPreview, Sources } from '../../lib/sources.svelte';

/** A hover only counts after this long, so the graph doesn't flicker while the pointer runs
 *  down the list. */
const HOVER_DELAY_MS = 80;

export type PreviewBackdrop = 'dim' | 'hide';

export class Preview {
	/** The product being previewed, once its curves are in. */
	shown = $state.raw<{ product: ProductDetail; curves: ProductPreview } | null>(null);
	/** The measurement row under the pointer, drawn picked out from the rest. */
	highlighted = $state<number | null>(null);
	/** What happens to the curves already on the graph during a preview. */
	backdrop = $state<PreviewBackdrop>('dim');

	#wanted: number | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private sources: Sources) {}

	hover(product: ProductDetail, measurement: number | null = null): void {
		this.highlighted = measurement;
		if (this.#wanted === product.product) return;
		this.#wanted = product.product;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.#load(product), HOVER_DELAY_MS);
	}

	clear(): void {
		clearTimeout(this.#timer);
		this.#wanted = null;
		this.highlighted = null;
		this.shown = null;
	}

	async #load(product: ProductDetail): Promise<void> {
		try {
			const curves = await this.sources.previewOf(product);
			// The pointer may have moved on while the curves loaded.
			if (this.#wanted === product.product) this.shown = { product, curves };
		} catch {
			// A curve file that didn't load just means no preview. Adding it shows the error.
			if (this.#wanted === product.product) this.shown = null;
		}
	}
}
