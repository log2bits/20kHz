<script lang="ts">
	// A brand's sound percentile, from the average of its products' curves. Hovering or focusing it
	// shows how all its products spread, with the median one marked.
	import BrandSpread from './BrandSpread.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import { MODE_WORDS } from './modeWords';
	import { MODE_OF_KIND } from './results';
	import { percentileColor } from '../ui/percentileColor';
	import { BRAND_MEDIANS, BRAND_MIDDLE_HALVES, BRAND_PERCENTILES, BRAND_SPREADS } from '../../lib/brandPercentiles';
	import type { DeviceKind } from '../../lib/types';

	let { brand, kind }: { brand: string; kind: DeviceKind } = $props();

	/** Long enough that sweeping down the list doesn't flash a card for every row. */
	const SHOW_DELAY_MS = 300;
	const CARD_WIDTH = 280;
	const SPREAD_HEIGHT = 56;
	/** The card's padding on each side, as HoverCard sets it. */
	const CARD_PADDING_PX = 14;

	const percentile = $derived(BRAND_PERCENTILES[kind][brand]);
	const spread = $derived(BRAND_SPREADS[kind][brand]);
	const median = $derived(BRAND_MEDIANS[kind][brand]);
	const middleHalf = $derived(BRAND_MIDDLE_HALVES[kind][brand]);
	const products = $derived(MODE_WORDS[MODE_OF_KIND[kind]].products);

	let anchor = $state<HTMLSpanElement | null>(null);
	let open = $state(false);
	let showing: ReturnType<typeof setTimeout> | undefined;

	function show() {
		clearTimeout(showing);
		showing = setTimeout(() => (open = true), SHOW_DELAY_MS);
	}

	function hide() {
		clearTimeout(showing);
		open = false;
	}
</script>

{#if percentile === undefined}
	<span class="numbers percentile" title="No sound percentile: none of its products could be ranked">-</span>
{:else}
	<span
		bind:this={anchor}
		class="numbers percentile"
		role="button"
		tabindex="0"
		aria-label="Sound percentile {percentile}, about {brand}'s spread"
		style:color={percentileColor(percentile)}
		onpointerenter={show}
		onpointerleave={hide}
		onfocus={() => (open = true)}
		onblur={hide}
	>
		{percentile}
	</span>
	<HoverCard {anchor} {open} width={CARD_WIDTH} label="{brand}'s sound percentiles">
		<div class="title">{brand}</div>
		{#if spread && median !== undefined}
			<div class="graph">
				<BrandSpread {spread} {median} width={CARD_WIDTH - 2 * CARD_PADDING_PX} height={SPREAD_HEIGHT} />
				<div class="axis"><span>0</span><span>50</span><span>99</span></div>
			</div>
		{/if}
		<dl>
			<dt>Average</dt>
			<dd class="numbers" style:color={percentileColor(percentile)}>{percentile}</dd>
			{#if median !== undefined}
				<dt>Median</dt>
				<dd class="numbers" style:color={percentileColor(median)}>{median}</dd>
			{/if}
			{#if middleHalf}
				<dt>Middle half</dt>
				<dd class="numbers">{middleHalf[0]} to {middleHalf[1]}</dd>
			{/if}
		</dl>
		<p>The average of its products' curves sounds better than {percentile}% of {products}. Each is ranked by how close it sits to the middle of the preference bounds, as most people hear it.</p>
	</HoverCard>
{/if}

<style>
	.percentile {
		text-align: right;
		border-radius: var(--radius-control);
		cursor: default;
	}
	.title {
		margin-bottom: 10px;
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
		font-size: 11px;
	}
	dl {
		display: grid;
		grid-template-columns: 84px minmax(0, 1fr);
		row-gap: 4px;
		margin: 0 0 8px;
	}
	dt {
		color: var(--text-quiet);
	}
	dd {
		margin: 0;
	}
	p {
		margin: 0;
		color: var(--text-quiet);
		font-size: 12px;
		line-height: 1.45;
	}
</style>
