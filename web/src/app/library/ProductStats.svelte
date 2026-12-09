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
	const words = $derived(MODE_WORDS[deviceMode.current]);
</script>

<HoverCard {anchor} {open} width={CARD_WIDTH} label="{name}'s stats">
	<div class="title">{name}</div>
	<p class="summary">
		{#if percentile === null}
			No sound percentile, since none of its measurements has a DF.
		{:else if percentile === undefined}
			Still ranking it.
		{:else}
			This {words.one} sounds better than <span style:color={percentileColor(percentile)}>{percentile}%</span> of {words.products}.
		{/if}
	</p>
	<dl>
		<dt>Measurements</dt>
		<dd class="numbers">{measurements}</dd>
		{#if variations > 0}
			<dt>Variations</dt>
			<dd class="numbers">{variations}</dd>
		{/if}
		{#if percentile != null}
			<dt>Sound percentile</dt>
			<dd class="numbers" style:color={percentileColor(percentile)}>{percentile}</dd>
		{/if}
	</dl>
	{#if percentile != null}<p>Ranked by how close its curve sits to the middle of the preference bounds, as most people hear it.</p>{/if}
</HoverCard>

<style>
	.title {
		margin-bottom: 8px;
		font-weight: 600;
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
