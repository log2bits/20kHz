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
	import { BRAND_AVERAGE_RANKS, BRAND_PERCENTILES, BRAND_SPREADS } from '../../lib/brandPercentiles';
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
	const averageRank = $derived(BRAND_AVERAGE_RANKS[kind][brand]);
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{brand}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="heading">
		<span class="title">{brand}</span>
		<span class="count">{plural(total, 'product')}</span>
	</div>
	<p class="summary">
		{#if percentile === undefined}
			No sound percentile, since none of its products could be ranked.
		{:else}
			Sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {MODE_WORDS[MODE_OF_KIND[kind]].one} brands.
		{/if}
	</p>
	{#if spread && averageRank !== undefined}
		<div class="spread">
			<BrandSpread {spread} mark={averageRank} width={INNER_WIDTH} height={SPREAD_HEIGHT} />
			<div class="ends"><span>Worse</span><span>Better</span></div>
		</div>
	{/if}
	{#if percentile !== undefined}<div class="tone"><ToneSummary load={loadTone} width={INNER_WIDTH} /></div>{/if}
</HoverCard>

<style>
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
	}
	.title {
		font-weight: 600;
	}
	.count,
	.ends {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.count {
		white-space: nowrap;
	}
	.summary {
		margin: 2px 0 0;
		color: var(--text-quiet);
	}
	.spread {
		margin-top: 8px;
	}
	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: 2px;
	}
	.tone {
		margin-top: 12px;
	}
</style>
