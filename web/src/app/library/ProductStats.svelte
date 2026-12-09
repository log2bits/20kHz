<script lang="ts">
	// A product's card beside its row: its sound percentile, how it sounds, and how many
	// measurements that comes from.
	import HoverCard from '../ui/HoverCard.svelte';
	import ToneSummary from './ToneSummary.svelte';
	import { MODE_WORDS } from './modeWords';
	import { percentileColor } from '../ui/percentileColor';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { plural } from '../../lib/numberText';
	import type { ToneCurve } from '../../lib/soundPercentile';
	import type { StatsHover } from './statsHover.svelte';

	let {
		name,
		measurements,
		variations,
		percentile,
		loadTone,
		anchor,
		hover,
	}: {
		name: string;
		measurements: number;
		variations: number;
		/** Undefined while it's being ranked, null when it can't be. */
		percentile: number | null | undefined;
		loadTone: () => Promise<ToneCurve | null>;
		anchor: HTMLElement | null;
		hover: StatsHover;
	} = $props();

	const CARD_WIDTH = 220;
	/** The card's padding on each side, as HoverCard sets it. */
	const CARD_PADDING_PX = 14;
	const words = $derived(MODE_WORDS[deviceMode.current]);
	const counts = $derived([plural(measurements, 'measurement'), variations > 0 ? plural(variations, 'variation') : ''].filter(Boolean).join(', '));
</script>

<HoverCard {anchor} open={hover.open} width={CARD_WIDTH} label="{name}'s stats" interactive onpointerenter={hover.enter} onpointerleave={hover.leave}>
	<div class="title">{name}</div>
	<p class="summary">
		{#if percentile === null}
			No sound percentile, since none of its measurements has a DF.
		{:else if percentile === undefined}
			Still ranking it.
		{:else}
			Sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {words.products}.
		{/if}
	</p>
	{#if percentile !== null}<ToneSummary load={loadTone} width={CARD_WIDTH - 2 * CARD_PADDING_PX} />{/if}
	<p class="counts">{counts}</p>
</HoverCard>

<style>
	.title {
		font-weight: 600;
	}
	.summary {
		margin: 2px 0 8px;
		color: var(--text-quiet);
	}
	.counts {
		margin: 8px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
