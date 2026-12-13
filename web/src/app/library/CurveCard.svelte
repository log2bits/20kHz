<script lang="ts">
	// The hover card for one of your files or a piece of your gear, drawn like a product's card:
	// its name, where it comes from, its sound percentile and how it sounds.
	import HoverCard from '../ui/HoverCard.svelte';
	import ToneSummary from './ToneSummary.svelte';
	import { percentileColor } from '../ui/percentileColor';
	import { GUTTER, INSET } from '../ui/geometry';
	import type { CardScore } from './curveScore';
	import type { StatsHover } from './statsHover.svelte';

	let {
		name,
		note,
		score,
		unranked,
		anchor,
		hover,
	}: {
		name: string;
		/** Where it comes from, in a line. */
		note: string;
		score: CardScore | null;
		/** What the card says when it can't be ranked. */
		unranked: string;
		anchor: HTMLElement | null;
		hover: StatsHover;
	} = $props();

	/** As ProductStats sizes its card. */
	const CARD_WIDTH = 240;
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{name}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="title-row">{name}</div>
	<p class="note">
		{#if !score}
			{unranked}
		{:else if score.percentile === undefined}
			Still ranking it.
		{:else}
			Sounds better than <span style:color={percentileColor(score.percentile)}>{score.percentile}%</span> of {score.products}.
		{/if}
	</p>
	{#if score}<ToneSummary load={score.tone} width={CARD_WIDTH - 2 * (GUTTER + INSET)} />{/if}
	<p class="note">{note}</p>
</HoverCard>
