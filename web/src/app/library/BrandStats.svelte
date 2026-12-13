<script lang="ts">
	// A brand's card beside its row: its sound percentile among brands with how its own products
	// spread, then how its average sounds.
	import BrandSpread from './BrandSpread.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import ToneSummary from './ToneSummary.svelte';
	import { MODE_WORDS } from './modeWords';
	import { MODE_OF_KIND } from './results';
	import { percentileColor } from '../ui/percentileColor';
	import { plural } from '../../lib/numberText';
	import { GUTTER, INSET } from '../ui/geometry';
	import { BRAND_PERCENTILES, BRAND_SPREADS, type BrandRanking } from '../../lib/brandPercentiles';

	import type { ToneCurve } from '../../lib/soundPercentile';
	import type { StatsHover } from './statsHover.svelte';

	let {
		brand,
		ranking,
		total,
		loadTone,
		anchor,
		hover,
	}: { brand: string; ranking: BrandRanking; total: number; loadTone: () => Promise<ToneCurve | null>; anchor: HTMLElement | null; hover: StatsHover } = $props();

	const CARD_WIDTH = 240;
	/** The graphs' width: the card's, less its gutter and the inset its text starts at. */
	const INNER_WIDTH = CARD_WIDTH - 2 * (GUTTER + INSET);
	const SPREAD_HEIGHT = 20;

	const percentile = $derived(BRAND_PERCENTILES[ranking][brand]);
	const spread = $derived(BRAND_SPREADS[ranking][brand]);
	const among = $derived(ranking === 'all' ? 'other brands' : `${MODE_WORDS[MODE_OF_KIND[ranking]].one} brands`);
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{brand}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="title-row">
		<span>{brand}</span>
		<span class="aside end count">{plural(total, 'product')}</span>
	</div>
	<p class="note">
		{#if percentile === undefined}
			No sound percentile, since none of its products could be ranked.
		{:else}
			Sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {among}.
		{/if}
	</p>
	{#if spread}
		<div class="spread">
			<BrandSpread {spread} width={INNER_WIDTH} height={SPREAD_HEIGHT} />
			<div class="ends"><span>Worse</span><span>Better</span></div>
		</div>
	{/if}
	{#if percentile !== undefined}<ToneSummary load={loadTone} width={INNER_WIDTH} />{/if}
</HoverCard>

<style>
	/* Quiet text at a title's end sits an inset in, like a row's. */
	.count {
		padding-right: var(--inset);
		font-size: var(--size-small);
		white-space: nowrap;
	}
	/* In the text's column. */
	.spread {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: 0 var(--inset);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
