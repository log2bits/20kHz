// What the search is previewing on the graph: the product or brand under the pointer, or else
// the one last opened, as its curves and their average, and which measurement row the pointer
// is on.

import { untrack } from 'svelte';
import { productName, type ProductDetail } from '../../lib/database.svelte';
import type { AveragePreview } from '../../lib/averages';
import { earsPreview, type EarGroup } from '../../lib/ears';
import type { Sources } from '../../lib/sources.svelte';
import type { CatalogEntry } from '../../lib/catalog';
import type { HeadphoneKind } from '../../lib/types';
import { graphScale } from '../../lib/graphScale.svelte';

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

/** An ear group's preview key. */
export function earsKey(group: EarGroup): string {
	return `ears-${group.id}`;
}

export class Preview {
	/** What's being previewed, once its curves are in. */
	shown = $state.raw<{ target: PreviewTarget; curves: AveragePreview } | null>(null);
	/** The measurement row under the pointer, drawn picked out from the rest. */
	highlighted = $state<number | null>(null);
	/** What happens to the curves already on the graph during a preview. */
	backdrop = $state<PreviewBackdrop>('dim');
	/** A product clicked on the graph, for its row in the list to open. */
	openRequest = $state<number | null>(null);

	/** What's under the pointer, which may not be what's loading. */
	#wanted: PreviewTarget | null = null;
	#loading = false;
	/** Products and brands opened in the list, latest last. The latest stays on the graph
	 *  while the pointer isn't on something else. */
	#pinned: PreviewTarget[] = [];
	/** The key of what the pointer is on in the list, if anything. */
	#hovered: string | null = null;
	/** A measurement clicked on the graph or in the list. It stays on the graph while the pointer
	 *  isn't on another row, until something else is opened or it's let go. */
	#picked = $state.raw<{ target: PreviewTarget; measurement: number } | null>(null);

	constructor(private sources: Sources) {}

	hoverProduct(product: ProductDetail, measurement: number | null = null): void {
		this.hover(this.productTarget(product), measurement);
	}

	hoverBrand(brand: string, kind: HeadphoneKind, every: readonly HeadphoneKind[] | null = null): void {
		this.hover(this.brandTarget(brand, kind, every));
	}

	/** A target, bounds or DF curve from the results. */
	hoverEntry(entry: CatalogEntry): void {
		this.hover({ key: `entry-${entry.id}`, name: entry.name, load: () => this.sources.entryPreview(entry) });
	}

	/** Every ear in a group, with `ear` picked out when the pointer is on its row. */
	hoverEars(group: EarGroup, ear: number | null = null): void {
		this.hover(this.earsTarget(group), ear);
	}

	pinEars(group: EarGroup): () => void {
		return this.pin(this.earsTarget(group));
	}

	/** Keeps an opened product on the graph. The function it returns lets it go. */
	pinProduct(product: ProductDetail): () => void {
		return this.pin(this.productTarget(product));
	}

	pinBrand(brand: string, kind: HeadphoneKind, every: readonly HeadphoneKind[] | null = null): () => void {
		return this.pin(this.brandTarget(brand, kind, every));
	}

	/** Shows a product clicked among a brand's lines and opens its row, which keeps it on the
	 *  graph as opening it by hand does. */
	selectProduct(product: ProductDetail): void {
		this.hover(this.productTarget(product));
		this.#hovered = null;
		this.openRequest = product.product;
	}

	/** Picks out a measurement clicked on the graph until another is clicked or it's let go. */
	pickOut(measurement: number): void {
		const target = this.shown?.target;
		if (target) this.#pick(target, measurement);
	}

	isPicked(product: ProductDetail, measurement: number): boolean {
		return this.#pickedIn(productKey(product.product)) === measurement;
	}

	letGo(): void {
		if (!this.#picked) return;
		this.#picked = null;
		this.highlighted = null;
	}

	/** Clears the graph of the preview once something's added, so the new curve shows plainly.
	 *  Opened rows stay open but stop holding the graph, and the row under the pointer shows
	 *  again only once the pointer moves to another. */
	dismiss(): void {
		this.#pinned = [];
		this.#picked = null;
		this.highlighted = null;
		this.#wanted = null;
		this.shown = null;
	}

	/** Lets go of a picked measurement whose row leaves the list. */
	release(product: ProductDetail, measurement: number): void {
		if (this.isPicked(product, measurement)) this.letGo();
	}

	/** Loads what's shown again, for when the graph's scale changes how it's drawn. */
	reload(): void {
		const target = this.shown?.target;
		if (!target) return;
		void target.load().then(
			(curves) => this.shown?.target.key === target.key && (this.shown = { target, curves }),
			() => undefined,
		);
	}

	/** After the mode changes, a preview from the other mode's search is stale, but not what the
	 *  pointer is on: pointing at a product of another kind is what changes the mode. */
	modeChanged(): void {
		if (this.#hovered !== null && this.#wanted?.key === this.#hovered) return;
		this.clear();
	}

	/** Back to the picked measurement, or the latest opened product or brand, or to nothing. */
	clear(): void {
		this.#hovered = null;
		const focus = this.#picked?.target ?? this.#pinned.at(-1) ?? null;
		this.highlighted = this.#pickedIn(focus?.key ?? null);
		if (!focus) {
			this.#wanted = null;
			this.shown = null;
			return;
		}
		if (this.#wanted?.key === focus.key) return;
		this.#wanted = focus;
		void this.#loadWanted();
	}

	private productTarget(product: ProductDetail): PreviewTarget {
		return { key: productKey(product.product), name: productName(product), load: () => this.sources.averages.productPreview(product, graphScale.measured) };
	}

	/** A brand's products of `kind`, or with `every`, of each of those kinds against its own
	 *  kind's preference middle, put on `kind`'s. */
	private brandTarget(brand: string, kind: HeadphoneKind, every: readonly HeadphoneKind[] | null): PreviewTarget {
		const load = every ? () => this.sources.averages.brandPreviewAcrossKinds(brand, every, kind) : () => this.sources.averages.brandPreview(brand, kind, graphScale.measured);
		return { key: brandKey(brand), name: brand, load };
	}

	private earsTarget(group: EarGroup): PreviewTarget {
		const entries = this.sources.earEntriesOf(group);
		return { key: earsKey(group), name: group.name, load: () => earsPreview(entries) };
	}

	/** Starts loading right away. While one loads, only the latest one hovered waits its turn,
	 *  so a fast sweep down the list doesn't pile up loads. */
	private hover(target: PreviewTarget, measurement: number | null = null): void {
		this.highlighted = measurement ?? this.#pickedIn(target.key);
		this.#hovered = target.key;
		if (this.#wanted?.key === target.key) return;
		this.#wanted = target;
		void this.#loadWanted();
	}

	private pin(target: PreviewTarget): () => void {
		this.#pinned = [...this.#pinned.filter((pinned) => pinned.key !== target.key), target];
		// Opening something else takes the focus from a pick elsewhere. Pins come from effects,
		// which mustn't rerun, and so unpin, whenever the pick changes.
		untrack(() => {
			if (this.#picked && this.#picked.target.key !== target.key) this.letGo();
		});
		return () => {
			const wasLatest = this.#pinned.at(-1)?.key === target.key;
			this.#pinned = this.#pinned.filter((pinned) => pinned !== target);
			if (this.#picked?.target.key === target.key) this.#picked = null;
			// Closing what's shown falls back to what's still open, unless the pointer is on it.
			if (wasLatest && this.#wanted?.key === target.key && this.#hovered !== target.key) this.clear();
		};
	}

	#pick(target: PreviewTarget, measurement: number): void {
		this.#picked = { target, measurement };
		this.highlighted = measurement;
		if (this.#wanted?.key === target.key) return;
		this.#wanted = target;
		void this.#loadWanted();
	}

	#pickedIn(key: string | null): number | null {
		return this.#picked && this.#picked.target.key === key ? this.#picked.measurement : null;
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
