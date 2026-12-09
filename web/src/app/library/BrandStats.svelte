<script lang="ts">
	// A brand's card beside its row: its sound percentile among brands, how its average sounds,
	// its best product, and a tiny spread of how its own products rank.
	import BrandSpread from './BrandSpread.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import ToneSummary from './ToneSummary.svelte';
	import { MODE_WORDS } from './modeWords';
	import { MODE_OF_KIND } from './results';
	import { percentileColor } from '../ui/percentileColor';
	import { plural } from '../../lib/numberText';
	import { BRAND_BEST, BRAND_MEDIANS, BRAND_MIDDLE_HALVES, BRAND_PERCENTILES, BRAND_SPREADS } from '../../lib/brandPercentiles';
	import type { DeviceKind } from '../../lib/types';
	import type { ToneCurve } from '../../lib/soundPercentile';
	import type { StatsHover } from './statsHover.svelte';

	let {
		brand,
		kind,
		total,
		loadTone,
		anchor,
		hover,
	}: { brand: string; kind: DeviceKind; total: number; loadTone: () => Promise<ToneCurve | null>; anchor: HTMLElement | null; hover: StatsHover } = $props();

	const CARD_WIDTH = 220;
	/** The card's padding on each side, as HoverCard sets it. */
	const CARD_PADDING_PX = 14;
	const INNER_WIDTH = CARD_WIDTH - 2 * CARD_PADDING_PX;
	const SPREAD_HEIGHT = 20;

	const percentile = $derived(BRAND_PERCENTILES[kind][brand]);
	const spread = $derived(BRAND_SPREADS[kind][brand]);
	const median = $derived(BRAND_MEDIANS[kind][brand]);
	const middleHalf = $derived(BRAND_MIDDLE_HALVES[kind][brand]);
	const best = $derived(BRAND_BEST[kind][brand]);
	const words = $derived(MODE_WORDS[MODE_OF_KIND[kind]]);
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{brand}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="title">{brand}</div>
	<p class="summary">
		{#if percentile === undefined}
			No sound percentile, since none of its products could be ranked.
		{:else}
			Sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {words.one} brands.
		{/if}
	</p>
	{#if percentile !== undefined}<ToneSummary load={loadTone} width={INNER_WIDTH} />{/if}
	{#if best && total > 1}
		<p class="best">Best is the {best[0]}, better than <span style:color={percentileColor(best[1])}>{best[1]}%</span> of {words.products}.</p>
	{/if}
	{#if spread && median !== undefined && middleHalf}
		<div class="spread">
			<BrandSpread {spread} {median} width={INNER_WIDTH} height={SPREAD_HEIGHT} />
			<div class="caption">Half its {words.products} rank between {middleHalf[0]} and {middleHalf[1]}.</div>
		</div>
	{/if}
	<p class="counts">{plural(total, 'product')}</p>
</HoverCard>

<style>
	.title {
		font-weight: 600;
	}
	.summary {
		margin: 2px 0 8px;
		color: var(--text-quiet);
	}
	.best {
		margin: 8px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.spread {
		margin-top: 10px;
	}
	.caption {
		margin-top: 2px;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.counts {
		margin: 8px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
