<script lang="ts">
	import DfStatusIcon from './DfStatusIcon.svelte';
	import { CATEGORY_LABELS, dfStatus, productName } from '../lib/database.svelte';
	import type { Library } from '../lib/library.svelte';
	import { averageable, databaseEntryId, type Sources } from '../lib/sources.svelte';

	/** One product from the database and every measurement of it. */
	let { library, sources, product, onback }: { library: Library; sources: Sources; product: number; onback: () => void } = $props();

	const detail = $derived(sources.database.product(product));
	const averaging = $derived(sources.loading.includes(`average-${product}`));
	const toAverage = $derived(detail ? averageable(detail.measurement_list) : []);


	function plural(count: number, word: string): string {
		return `${count} ${word}${count === 1 ? '' : 's'}`;
	}
</script>

{#if detail}
	<!-- Clicks keep focus in the search field, so the results stay open. -->
	<div class="product" role="presentation" onmousedown={(event) => event.preventDefault()}>
		<div class="head">
			<button class="back" onclick={onback}>Back</button>
			<div class="title">
				<h3>{productName(detail)}</h3>
				<p class="muted">{CATEGORY_LABELS[detail.category]}, {plural(detail.measurements, 'measurement')}</p>
			</div>
			{#if toAverage.length > 1}
				<button
					class="average"
					aria-disabled={averaging}
					onclick={() => !averaging && sources.addAverage(detail, detail.measurement_list)}
					title={toAverage.length < detail.measurements
						? `Adds the ${toAverage.length} measurements with a DF faint, and an expression curve averaging them. The rest have no DF to compensate them with.`
						: 'Adds every measurement faint, and an expression curve averaging them'}
				>
					{averaging ? 'Adding...' : toAverage.length < detail.measurements ? `Average ${toAverage.length} with a DF` : `Average all ${detail.measurements}`}
				</button>
			{/if}
		</div>

		<ul class="measurements" aria-label="Measurements">
			{#each detail.measurement_list as info (info.measurement)}
				{@const added = library.isAdded(databaseEntryId(info.measurement))}
				{@const loading = sources.loading.includes(databaseEntryId(info.measurement))}
				<li>
					<div class="who">
						<span class="measurer">{info.measurer}</span>
						<DfStatusIcon status={dfStatus(info)} />
						{#if info.site !== info.measurer}<span class="muted">on {info.site}</span>{/if}
						<div class="detail">
							{[info.rig === 'Unknown' ? 'Rig not stated' : info.rig, info.sample, info.left && info.right ? 'L and R' : info.average ? 'L and R averaged' : 'One channel'].filter(Boolean).join(', ')}
						</div>
					</div>
					<a class="source" href={info.url} target="_blank" rel="noopener noreferrer" title="Open it where it was published: {info.label}">Source</a>
					<!-- aria-disabled rather than disabled, so the button keeps focus and the results stay open. -->
					<button class="add" aria-disabled={added || loading} class:done={added} onclick={() => sources.addMeasurement(detail, info)}>
						{loading ? 'Loading...' : added ? 'On the graph' : 'Add'}
					</button>
				</li>
			{/each}
		</ul>

	</div>
{/if}

<style>
	.product {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 2px;
	}
	.head {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 2px 4px 6px;
		border-bottom: 1px solid var(--grid);
	}
	.back {
		flex: none;
		font-size: var(--text-detail);
		padding: 3px 10px;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	.average {
		flex: none;
		font-size: var(--text-detail);
		padding: 3px 10px;
		border-color: var(--after);
	}
	.average[aria-disabled='true'] {
		opacity: 0.7;
		cursor: default;
	}
	h3 {
		margin: 0;
		font-size: var(--text-body);
		color: var(--text);
		overflow-wrap: anywhere;
	}
	.muted {
		margin: 0;
		font-size: var(--text-small);
		color: var(--muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.measurements li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 4px;
		border-radius: var(--radius-small);
	}
	.measurements li:hover {
		background: var(--selected);
	}
	.who {
		flex: 1;
		min-width: 0;
		font-size: var(--text-body);
	}
	.measurer {
		color: var(--text);
		margin-right: 6px;
	}
	.detail {
		font-size: var(--text-small);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.source {
		flex: none;
		font-size: var(--text-detail);
		color: var(--after);
	}
	.add {
		flex: none;
		min-width: 6.5em;
		font-size: var(--text-detail);
		padding: 3px 8px;
	}
	.add[aria-disabled='true'] {
		cursor: default;
		opacity: 0.7;
	}
	.add.done {
		color: var(--after);
	}
</style>
