<script lang="ts">
	// One product from the database and every measurement of it, to add one or their average.
	// It shows inside the search results and the Sounds like panel.
	import IconButton from '../../ui/IconButton.svelte';
	import Icon from '../../ui/Icon.svelte';
	import Badge from '../../ui/Badge.svelte';
	import { CATEGORY_LABELS, dfStatus, productName, type DfStatus } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { averageable, databaseEntryId, type Sources } from '../../lib/sources.svelte';

	let { library, sources, product, onback }: { library: Library; sources: Sources; product: number; onback: () => void } = $props();

	const detail = $derived(sources.database.product(product));
	const averaging = $derived(sources.loading.includes(`average-${product}`));
	const toAverage = $derived(detail ? averageable(detail.measurement_list) : []);
	const DF_BADGES: Record<DfStatus['kind'], { text: string; tone: 'muted' | 'faint' | 'warning' } | null> = {
		verified: { text: 'DF', tone: 'muted' },
		guessed: null,
		unknown: { text: 'Raw', tone: 'warning' },
	};

	function plural(count: number, word: string): string {
		return `${count} ${word}${count === 1 ? '' : 's'}`;
	}
</script>

{#if detail}
	<div class="product">
		<div class="head">
			<IconButton icon="back" label="Back to the results" onclick={onback} />
			<div class="title">
				<span class="name">{productName(detail)}</span>
				<span class="sub">{CATEGORY_LABELS[detail.category]}, {plural(detail.measurements, 'measurement')}</span>
			</div>
			{#if toAverage.length > 1}
				<button
					class="primary"
					disabled={averaging}
					onclick={() => sources.addAverage(detail, detail.measurement_list)}
					title={toAverage.length < detail.measurements
						? `Adds the ${toAverage.length} measurements with a DF faint, and an expression curve averaging them. The rest have no DF to compensate them with.`
						: 'Adds every measurement faint, and an expression curve averaging them'}
				>
					{averaging ? 'Adding' : `Average ${toAverage.length}`}
				</button>
			{/if}
		</div>

		<ul class="row-list scroll-list measurements" aria-label="Measurements">
			{#each detail.measurement_list as info (info.measurement)}
				{@const id = databaseEntryId(info.measurement)}
				{@const added = library.isAdded(id)}
				{@const loading = sources.loading.includes(id)}
				{@const status = dfStatus(info)}
				{@const badge = DF_BADGES[status.kind]}
				<li>
					<div class="who">
						<span class="row-name">{info.measurer}{info.site !== info.measurer ? ` on ${info.site}` : ''}</span>
						<span class="sub">{[info.rig === 'Unknown' ? 'Rig not stated' : info.rig, info.sample, info.left && info.right ? 'L and R' : info.average ? 'L and R averaged' : 'One channel'].filter(Boolean).join(', ')}</span>
					</div>
					<span class="badge-slot">{#if badge}<Badge {...badge} title={status.text} />{/if}</span>
					<a class="row-control source" href={info.url} target="_blank" rel="noopener noreferrer" title="Open it where it was published: {info.label}" aria-label="Source"><Icon name="link" size={12} /></a>
					<button class="add" disabled={added || loading} onclick={() => sources.addMeasurement(detail, info)}>{loading ? 'Loading' : added ? 'Added' : 'Add'}</button>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	.product {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}
	.head {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		padding: var(--pad);
		border-bottom: 1px solid var(--line);
		background: var(--background-a);
		--field: var(--background-b);
	}
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.sub {
		color: var(--faint);
		font-size: var(--text-small);
		line-height: var(--text-small-line);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Two lines a row, so each row is taller than the usual one. */
	.measurements {
		--row-columns: minmax(0, 1fr) auto auto auto;
		flex: 1 1 auto;
		min-height: 0;
		margin: var(--pad) 0 var(--pad) var(--pad);
		row-gap: 4px;
	}
	.measurements > li {
		height: auto;
		padding-block: 4px;
		background: transparent;
	}
	.who {
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: var(--text-line);
	}
	.source {
		display: grid;
		place-items: center;
		width: var(--pill-height);
		height: var(--pill-height);
		color: var(--faint);
	}
	.source:hover {
		color: var(--text);
	}
	.add {
		height: var(--pill-height);
		padding: 0 7px;
		border-radius: 999px;
		corner-shape: round;
		font-size: 9.5px;
	}
</style>
