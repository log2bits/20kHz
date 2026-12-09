<script lang="ts">
	// A product's stats in a card beside its row: how many measurements, and the sound percentile
	// of their average.
	import HoverCard from '../ui/HoverCard.svelte';
	import { MODE_WORDS } from './modeWords';
	import { percentileColor } from '../ui/percentileColor';
	import { deviceMode } from '../../lib/deviceMode.svelte';

	let {
		name,
		measurements,
		variations,
		percentile,
		anchor,
		open,
	}: {
		name: string;
		measurements: number;
		variations: number;
		/** Undefined while it's being ranked, null when it can't be. */
		percentile: number | null | undefined;
		anchor: HTMLElement | null;
		open: boolean;
	} = $props();

	const CARD_WIDTH = 260;
	const products = $derived(MODE_WORDS[deviceMode.current].products);
</script>

<HoverCard {anchor} {open} width={CARD_WIDTH} label="{name}'s stats">
	<div class="title">{name}</div>
	<dl>
		<dt>Measurements</dt>
		<dd class="numbers">{measurements}</dd>
		{#if variations > 0}
			<dt>Variations</dt>
			<dd class="numbers">{variations}</dd>
		{/if}
		{#if percentile != null}
			<dt>Percentile</dt>
			<dd class="numbers" style:color={percentileColor(percentile)}>{percentile}</dd>
		{/if}
	</dl>
	{#if percentile === null}
		<p>No sound percentile, since none of its measurements has a DF.</p>
	{:else if percentile === undefined}
		<p>Still ranking it.</p>
	{:else}
		<p>The average of its measurements sounds better than {percentile}% of {products}.</p>
	{/if}
</HoverCard>

<style>
	.title {
		margin-bottom: 8px;
		font-weight: 600;
	}
	dl {
		display: grid;
		grid-template-columns: 104px minmax(0, 1fr);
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
		font-size: var(--size-small);
		line-height: 1.45;
	}
</style>
