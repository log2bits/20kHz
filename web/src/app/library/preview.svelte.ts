// What the search is previewing on the graph: the product or brand under the pointer, or else
// the one last opened, as its curves and their average, and which measurement row the pointer
// is on.

import { productName, type ProductDetail } from '../../lib/database.svelte';
import type { AveragePreview } from '../../lib/averages';
import type { Sources } from '../../lib/sources.svelte';
import type { DeviceKind } from '../../lib/types';

export type PreviewBackdrop = 'dim' | 'hide';

/** Something the search can preview: a product or a whole brand. */
export interface PreviewTarget {
	key: string;
	name: string;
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
	/** Products and brands opened in the list, latest last. The latest stays on the graph
	 *  while the pointer isn't on something else. */
	#pinned: PreviewTarget[] = [];
	/** The key of what the pointer is on in the list, if anything. */
	#hovered: string | null = null;

	constructor(private sources: Sources) {}

	hoverProduct(product: ProductDetail, measurement: number | null = null): void {
		this.hover(this.productTarget(product), measurement);
	}

	hoverBrand(brand: string, kind: DeviceKind): void {
		this.hover(this.brandTarget(brand, kind));
	}

	/** Keeps an opened product on the graph. The function it returns lets it go. */
	pinProduct(product: ProductDetail): () => void {
		return this.pin(this.productTarget(product));
	}

	pinBrand(brand: string, kind: DeviceKind): () => void {
		return this.pin(this.brandTarget(brand, kind));
	}

	/** Shows a product picked from a brand's lines on the graph, until the pointer goes back to
	 *  the list. */
	showProduct(product: ProductDetail): void {
		this.hover(this.productTarget(product));
		this.#hovered = null;
	}

	/** Picks out a measurement clicked on the graph, as hovering its row does. */
	pickOut(measurement: number): void {
		this.highlighted = measurement;
	}

	/** Back to the latest opened product or brand, or to nothing. */
	clear(): void {
		this.highlighted = null;
		this.#hovered = null;
		const pinned = this.#pinned.at(-1) ?? null;
		if (!pinned) {
			this.#wanted = null;
			this.shown = null;
			return;
		}
		if (this.#wanted?.key === pinned.key) return;
		this.#wanted = pinned;
		void this.#loadWanted();
	}

	private productTarget(product: ProductDetail): PreviewTarget {
		return { key: productKey(product.product), name: productName(product), load: () => this.sources.averages.productPreview(product) };
	}

	private brandTarget(brand: string, kind: DeviceKind): PreviewTarget {
		return { key: brandKey(brand), name: brand, load: () => this.sources.averages.brandPreview(brand, kind) };
	}

	/** Starts loading right away. While one loads, only the latest one hovered waits its turn,
	 *  so a fast sweep down the list doesn't pile up loads. */
	private hover(target: PreviewTarget, measurement: number | null = null): void {
		this.highlighted = measurement;
		this.#hovered = target.key;
		if (this.#wanted?.key === target.key) return;
		this.#wanted = target;
		void this.#loadWanted();
	}

	private pin(target: PreviewTarget): () => void {
		this.#pinned = [...this.#pinned.filter((pinned) => pinned.key !== target.key), target];
		return () => {
			const wasLatest = this.#pinned.at(-1)?.key === target.key;
			this.#pinned = this.#pinned.filter((pinned) => pinned !== target);
			// Closing what's shown falls back to what's still open, unless the pointer is on it.
			if (wasLatest && this.#wanted?.key === target.key && this.#hovered !== target.key) this.clear();
		};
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
				if (this.#wanted?.key === target.key) this.shown = curves.curves.length > 0 ? { target, curves } : null;
			} catch {
				// A curve file that didn't load just means no preview. Adding it shows the error.
				if (this.#wanted?.key === target.key) this.shown = null;
			}
		}
		this.#loading = false;
	}
}
