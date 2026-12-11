<script lang="ts">
	// A curve's card beside its row in Compare, drawn like the Library's product cards: its sound
	// percentile as a sentence, then how it sounds.
	import HoverCard from '../ui/HoverCard.svelte';
	import ToneSummary from '../library/ToneSummary.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import { percentileColor } from '../ui/percentileColor';
	import { percentileOf, sourceOf, toneOf } from '../graph/curveFacts';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { StatsHover } from '../library/statsHover.svelte';

	let { item, library, sources, anchor, hover }: { item: LibraryItem; library: Library; sources: Sources; anchor: HTMLElement | null; hover: StatsHover } = $props();

	/** As ProductStats sizes its card. */
	const CARD_WIDTH = 220;
	const CARD_PADDING_PX = 14;
	const percentile = $derived(percentileOf(library, sources, item));
	const words = $derived(MODE_WORDS[deviceMode.current]);
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{item.name}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="title">{item.name}</div>
	<p class="source">{sourceOf(item)}</p>
	{#if percentile !== null}
		<p class="summary">Sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {words.products}.</p>
		<ToneSummary load={() => Promise.resolve(toneOf(library, sources, item))} width={CARD_WIDTH - 2 * CARD_PADDING_PX} />
	{/if}
</HoverCard>

<style>
	.title {
		font-weight: 600;
	}
	.source {
		margin: 2px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.summary {
		margin: 6px 0 8px;
		color: var(--text-quiet);
	}
</style>
