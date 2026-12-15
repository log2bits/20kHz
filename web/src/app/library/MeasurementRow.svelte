<script lang="ts">
	// One measurement of a product: who measured it and how far to trust its DF. Hovering picks
	// its line out of the preview and shows the rest in a card beside it. Clicking it or + adds
	// just this one.
	import DfMark from '../ui/DfMark.svelte';
	import FingerprintList from '../ui/FingerprintList.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { dfStatus, problemText, productName, withDf, type MeasurementInfo, type ProductDetail } from '../../lib/database.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { measurementOrigin, originKey } from '../../lib/origin';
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
		depth = 0,
	}: { product: ProductDetail; info: MeasurementInfo; library: Library; sources: Sources; preview: Preview; variant?: string; depth?: number } = $props();

	const CARD_WIDTH = 280;

	let row = $state<HTMLDivElement | null>(null);
	const details = new StatsHover();

	const key = $derived(originKey(measurementOrigin(info.measurement)));
	const added = $derived(library.withKey(key));
	const loading = $derived(sources.loading.includes(key));
	// A row picked on the graph that's closed or searched away lets go, so the pick can't hide.
	$effect(() => {
		const measurement = info.measurement;
		return () => preview.release(product, measurement);
	});
	const highlighted = $derived(preview.highlighted === info.measurement && preview.shown?.target.key === productKey(product.product) && withDf([info]).length > 0);
	const status = $derived(dfStatus(info));
	const problem = $derived(info.problem ? problemText(info.problem, product.category) : null);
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
	function add() {
		preview.dismiss();
		sources.addMeasurement(product, info);
	}
	const channels = $derived(info.average ? 'Left and right averaged by the source' : [info.left && 'left', info.right && 'right'].filter(Boolean).join(' and ') || 'Not given');
</script>

<div
	bind:this={row}
	class="list-row action measurement"
	class:picked={highlighted}
	style:--depth={depth}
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
	<button class="name" disabled={!!added || loading} title={variant ? `${info.measurer || info.site} (${variant})` : undefined} aria-label={addLabel} onclick={add}>
		{info.measurer || info.site}{#if variant}<span class="variant">({variant})</span>{/if}
	</button>
	{#if problem}<span class="problem-mark" title={problem} role="img" aria-label="Left out of the average"><Icon name="exclamation" size={15} /></span>{/if}
	<DfMark {status} />
	{#if added}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" disabled={loading} aria-label={addLabel} onclick={add}>
			<Icon name="plus" size={14} />
		</button>
	{/if}
</div>

<HoverCard anchor={row} open={details.open} width={CARD_WIDTH} label="About this measurement" interactive onpointerenter={details.enter} onpointerleave={details.leave}>
	<div class="title-row">{info.measurer || info.site}</div>
	<dl class="facts">
		<dt>Site</dt><dd>{info.site}</dd>
		<dt>Rig</dt><dd>{info.rig}</dd>
		{#if info.sample}<dt>Unit</dt><dd>{info.sample}</dd>{/if}
		<dt>Channels</dt><dd>{channels}</dd>
		<dt>Listed as</dt><dd>{info.label}</dd>
	</dl>
	<div class="note">
		{#if problem}<p class="with-icon problem"><Icon name="exclamation" size={15} /><span>{problem}</span></p>{/if}
		<p class="with-icon"><DfMark {status} /><span>{status.text}</span></p>
		{#if fingerprint?.rows.length && stated}
			{@const top = fingerprint.rows[0]}
			{@const statedChance = chanceText(fingerprint.rows.find((row) => row.key === inUse)?.probability ?? 0)}
			<p class="with-icon" class:problem={top.key !== inUse}>
				<Icon name="fingerprint" size={14} />
				<span>
					{#if top.key === inUse}Graph agrees, {statedChance}.{:else}Graph looks more like {top.label}, {chanceText(top.probability)}.{/if}
				</span>
			</p>
		{/if}
	</div>
	{#if fingerprint?.rows.length && !stated}
		<FingerprintList rows={fingerprint.rows} current={inUse} />
	{/if}
	{#if info.url}<p class="note"><a href={info.url} target="_blank" rel="noreferrer">Open on {info.site}</a></p>{/if}
</HoverCard>

<style>
	.lead {
		width: 16px;
		display: flex;
		flex: none;
	}
	/* Fills the row's height, so all of it adds the measurement. */
	.name {
		flex: 1;
		min-width: 0;
		align-self: stretch;
		margin: calc(-1 * var(--gap)) 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* One that's added already has nothing left to do. */
	.name:disabled {
		cursor: default;
	}
	.problem-mark {
		display: inline-flex;
		color: var(--warning-text);
	}
	.variant {
		margin-left: var(--gap);
		color: var(--text-quiet);
	}
	/* Name and value, the names quiet, in the note's column. */
	.facts {
		display: grid;
		grid-template-columns: 76px minmax(0, 1fr);
		row-gap: var(--gap);
		column-gap: var(--icon-gap);
		margin: 0;
		padding: 0 var(--inset);
	}
	dt {
		color: var(--text-quiet);
	}
	dd {
		margin: 0;
	}
	.note p {
		margin: 0;
	}
	.note p + p {
		margin-top: var(--paragraph);
	}
	.with-icon {
		display: flex;
		gap: var(--icon-gap);
	}
</style>
