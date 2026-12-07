// A long list built a screenful at a time. Hundreds of rows take a while to make, so the first
// screenful goes in at once and another follows each frame, rather than one long pause.

import { untrack } from 'svelte';

/** The rows built so far. Starts over when `items` changes. Call it while a component sets up. */
export function builtInSteps<Item>(items: () => Item[], rowPx: number): { readonly items: Item[] } {
	let builtCount = $state(0);
	$effect(() => {
		const all = items();
		const screenful = untrack(() => Math.max(1, Math.ceil(window.innerHeight / rowPx)));
		builtCount = screenful;
		let frame = 0;
		const buildMore = () => {
			builtCount += screenful;
			if (builtCount < all.length) frame = requestAnimationFrame(buildMore);
		};
		frame = requestAnimationFrame(buildMore);
		return () => cancelAnimationFrame(frame);
	});
	const built = $derived(items().slice(0, builtCount));
	return {
		get items() {
			return built;
		},
	};
}
