<script lang="ts">
	// One measurement of a product: who measured it and how far to trust its DF. Hovering picks
	// its line out of the preview and shows the rest in a card beside it, clicking keeps it picked
	// out, and + adds just this one.
	import DfMark from '../ui/DfMark.svelte';
	import FingerprintList from '../ui/FingerprintList.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { dfStatus, productName, withDf, type MeasurementInfo, type ProductDetail } from '../../lib/database.svelte';
	import { databaseEntryId, type Sources } from '../../lib/sources.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { productKey, type Preview } from './preview.svelte';
	import { StatsHover } from './statsHover.svelte';
	import { chanceText, rowInUse, type FingerprintRow } from '../../lib/fingerprint';

	let {
		product,
		info,
		library,
		sources,
		preview,
		variant = '',
	}: { product: ProductDetail; info: MeasurementInfo; library: Library; sources: Sources; preview: Preview; variant?: string } = $props();

	const CARD_WIDTH = 280;
	/** A card has room for the likeliest rows, with the rest a click away. */
	const FINGERPRINT_ROWS_FIRST = 2;
	let row = $state<HTMLDivElement | null>(null);
	const details = new StatsHover();

	const added = $derived(library.items.find((item) => item.catalogId === databaseEntryId(info.measurement)));
	const loading = $derived(sources.loading.includes(databaseEntryId(info.measurement)));
	const picked = $derived(preview.isPicked(product, info.measurement));
	// A picked row that's closed or searched away lets go, so the pick can't hide on the graph.
	$effect(() => {
		const measurement = info.measurement;
		return () => preview.release(product, measurement);
	});
	const highlighted = $derived(preview.highlighted === info.measurement && preview.shown?.target.key === productKey(product.product) && withDf([info]).length > 0);
	const status = $derived(dfStatus(info));
	const drawable = $derived(withDf([info]).length > 0);
	const addLabel = $derived(`Add ${info.measurer}'s ${productName(product)}${drawable ? '' : ". It has no DF, so you'll pick one"}`);
	// Worked out the first time the card opens, since it needs the measurement's curve.
	let fingerprint = $state<{ rows: FingerprintRow[]; df: string | null } | null>(null);
	$effect(() => {
		if (!details.open || fingerprint) return;
		sources.measurementFingerprint(info.measurement, product.category).then((found) => (fingerprint = found), () => {});
	});
	const stated = $derived(status.kind === 'verified' || status.kind === 'stand_in');
	const inUse = $derived(fingerprint && rowInUse(fingerprint.rows, fingerprint.df, product.category));
	const channels = $derived(info.average ? 'Left and right averaged by the source' : [info.left && 'left', info.right && 'right'].filter(Boolean).join(' and ') || 'Not given');
</script>

<div
	bind:this={row}
	class="row"
	class:highlighted
	role="listitem"
	onpointerenter={() => {
		preview.hoverProduct(product, info.measurement);
		details.enter();
	}}
	onpointerleave={details.leave}
	onfocusin={details.enter}
	onfocusout={details.leave}
>
	<span class="lead">
		{#if added}<Swatch color={library.colorOf(added)} />{:else if highlighted}<Swatch color="var(--preview)" thick />{/if}
	</span>
	<button
		class="name"
		aria-pressed={picked}
		disabled={!drawable}
		title={variant ? `${info.measurer || info.site} (${variant})` : undefined}
		onclick={() => preview.togglePick(product, info.measurement)}
	>
		{info.measurer || info.site}{#if variant}<span class="variant">({variant})</span>{/if}
	</button>
	<DfMark {status} />
	{#if added}
		<span></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={() => { preview.dismiss(); sources.addMeasurement(product, info); }}>
			<Icon name="plus" size={14} />
		</button>
	{/if}
</div>

<HoverCard anchor={row} open={details.open} width={CARD_WIDTH} label="About this measurement" interactive onpointerenter={details.enter} onpointerleave={details.leave}>
	<div class="title">{info.measurer || info.site}</div>
	<dl>
		<dt>Site</dt><dd>{info.site}</dd>
		<dt>Rig</dt><dd>{info.rig}</dd>
		{#if info.sample}<dt>Unit</dt><dd>{info.sample}</dd>{/if}
		<dt>Channels</dt><dd>{channels}</dd>
		<dt>Listed as</dt><dd>{info.label}</dd>
	</dl>
	<p class="df"><DfMark {status} /><span>{status.text}</span></p>
	{#if fingerprint?.rows.length}
		{@const top = fingerprint.rows[0]}
		{@const statedChance = chanceText(fingerprint.rows.find((row) => row.key === inUse)?.probability ?? 0)}
		{#if stated}
			<p class="fingerprint" class:disagrees={top.key !== inUse}>
				<Icon name="fingerprint" size={14} />
				<span>
					{#if top.key === inUse}The fingerprint agrees, {statedChance}.{:else}The fingerprint disagrees. Its top pick is {top.label}, {chanceText(top.probability)}, and the site's rig gets {statedChance}.{/if}
				</span>
			</p>
		{:else}
			<FingerprintList rows={fingerprint.rows} first={FINGERPRINT_ROWS_FIRST} current={inUse} />
		{/if}
	{/if}
	{#if info.url}<a href={info.url} target="_blank" rel="noreferrer">Open on {info.site}</a>{/if}
</HoverCard>

<style>
	.row {
		display: grid;
		grid-template-columns: 18px minmax(0, 1fr) 16px 16px;
		align-items: center;
		column-gap: 10px;
		height: var(--row-height);
		margin: 0 6px;
		padding: 0 16px 0 4px;
		border-radius: var(--radius-control);
		font-size: var(--size-body);
	}
	.row:hover {
		background: var(--surface-hover);
	}
	/* The measurement drawn in the average's place, tinted like it. */
	.row.highlighted {
		background: var(--accent-soft);
	}
	.lead {
		display: flex;
	}
	.name {
		min-width: 0;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* A measurement without a DF can't go on the graph, so there's nothing to pick out. */
	.name:disabled {
		cursor: default;
	}
	.variant {
		margin-left: 0.3em;
		color: var(--text-quiet);
	}
	.add {
		color: var(--text-off);
	}
	.row:hover .add:enabled {
		color: var(--text-main);
	}
	/* + puts the accent curve on the graph, so it turns the accent under the pointer. */
	.add:enabled:hover {
		color: var(--accent);
	}
	.title {
		margin-bottom: 8px;
		font-weight: 600;
	}
	dl {
		display: grid;
		grid-template-columns: 76px minmax(0, 1fr);
		row-gap: 4px;
		column-gap: 10px;
		margin: 0;
	}
	dt {
		color: var(--text-quiet);
	}
	dd {
		margin: 0;
	}
	.fingerprint {
		display: flex;
		gap: 8px;
		margin: 0 0 8px;
		color: var(--text-quiet);
		line-height: 1.4;
	}
	.fingerprint.disagrees {
		color: var(--warning-text);
	}
	.df {
		display: flex;
		gap: 8px;
		margin: 10px 0 8px;
		padding-top: 8px;
		border-top: 1px solid var(--line-strong);
		color: var(--text-quiet);
		line-height: 1.4;
	}
</style>
