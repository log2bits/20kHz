<script lang="ts">
	// A brand's stats in a card beside its row: how many products, its sound percentile from the
	// average of its products' curves, and how all its products spread, with the median marked.
	import BrandSpread from './BrandSpread.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import { MODE_WORDS } from './modeWords';
	import { MODE_OF_KIND } from './results';
	import { percentileColor } from '../ui/percentileColor';
	import { BRAND_MEDIANS, BRAND_MIDDLE_HALVES, BRAND_PERCENTILES, BRAND_SPREADS } from '../../lib/brandPercentiles';
	import type { DeviceKind } from '../../lib/types';

	let { brand, kind, total, anchor, open }: { brand: string; kind: DeviceKind; total: number; anchor: HTMLElement | null; open: boolean } = $props();

	const CARD_WIDTH = 280;
	const SPREAD_HEIGHT = 56;
	/** The card's padding on each side, as HoverCard sets it. */
	const CARD_PADDING_PX = 14;

	const percentile = $derived(BRAND_PERCENTILES[kind][brand]);
	const spread = $derived(BRAND_SPREADS[kind][brand]);
	const median = $derived(BRAND_MEDIANS[kind][brand]);
	const middleHalf = $derived(BRAND_MIDDLE_HALVES[kind][brand]);
	const words = $derived(MODE_WORDS[MODE_OF_KIND[kind]]);
	const summary = $derived(
		percentile === undefined
			? 'No sound percentile, since none of its products could be ranked.'
			: [`${brand}'s average ${words.one} sounds better than ${percentile}% of ${words.products}.`, median === undefined ? '' : `Its middle ${words.one} sounds better than ${median}%.`].filter(Boolean).join(' '),
	);
</script>

<HoverCard {anchor} {open} width={CARD_WIDTH} label="{brand}'s stats">
	<div class="title">{brand}</div>
	<p class="summary">{summary}</p>
	{#if spread && median !== undefined}
		<div class="graph">
			<BrandSpread {spread} {median} width={CARD_WIDTH - 2 * CARD_PADDING_PX} height={SPREAD_HEIGHT} />
			<div class="axis"><span>0</span><span>50</span><span>99</span></div>
		</div>
	{/if}
	<dl>
		<dt>Products</dt>
		<dd class="numbers">{total}</dd>
		{#if percentile !== undefined}
			<dt>Sound percentile</dt>
			<dd class="numbers" style:color={percentileColor(percentile)}>{percentile}</dd>
		{/if}
		{#if median !== undefined}
			<dt>Middle {words.one}</dt>
			<dd class="numbers" style:color={percentileColor(median)}>{median}</dd>
		{/if}
		{#if middleHalf}
			<dt>Middle half</dt>
			<dd class="numbers">{middleHalf[0]} to {middleHalf[1]}</dd>
		{/if}
	</dl>
	{#if percentile !== undefined}<p>Ranked by how close its curve sits to the middle of the preference bounds, as most people hear it.</p>{/if}
</HoverCard>

<style>
	.title {
		margin-bottom: 8px;
		font-weight: 600;
	}
	.graph {
		margin-bottom: 10px;
	}
	.axis {
		display: flex;
		justify-content: space-between;
		margin-top: 4px;
		color: var(--text-quiet);
		font-size: var(--size-caption);
	}
	dl {
		display: grid;
		grid-template-columns: 124px minmax(0, 1fr);
		row-gap: 4px;
		margin: 0 0 8px;
	}
	dt {
		color: var(--text-quiet);
	}
	dd {
		margin: 0;
	}
	.summary {
		margin-bottom: 10px;
		color: var(--text-main);
		font-size: var(--size-body);
	}
	p {
		margin: 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.45;
	}
</style>
