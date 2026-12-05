<script lang="ts">
	import { CATEGORY_LABELS, productName } from '../lib/database.svelte';
	import { databaseEntryId, type Library } from '../lib/library.svelte';

	/** One product from the database: every measurement of it, and products that sound alike. */
	let { library, product, onpick, onback }: { library: Library; product: number; onpick: (product: number) => void; onback: () => void } = $props();

	const SIMILAR_COUNT = 8;

	const detail = $derived(library.database.product(product));
	const similar = $derived(library.database.similar(product, SIMILAR_COUNT));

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
		</div>

		<ul class="measurements" aria-label="Measurements">
			{#each detail.measurement_list as info (info.measurement)}
				{@const added = library.isMeasurementAdded(info.measurement)}
				{@const loading = library.loading.includes(databaseEntryId(info.measurement))}
				<li>
					<div class="who">
						<span class="measurer">{info.measurer}</span>
						{#if info.site !== info.measurer}<span class="muted">on {info.site}</span>{/if}
						<div class="detail">
							{[info.rig === 'Unknown' ? 'Rig not stated' : info.rig, info.sample, info.left && info.right ? 'L and R' : 'One channel'].filter(Boolean).join(', ')}
						</div>
					</div>
					<a class="source" href={info.url} target="_blank" rel="noopener noreferrer" title="Open it where it was published: {info.label}">Source</a>
					<!-- aria-disabled rather than disabled, so the button keeps focus and the results stay open. -->
					<button class="add" aria-disabled={added || loading} class:done={added} onclick={() => library.addMeasurement(detail, info)}>
						{loading ? 'Loading...' : added ? 'On the graph' : 'Add'}
					</button>
				</li>
			{/each}
		</ul>

		{#if similar.length > 0}
			<h4 title="Closest average response from 20 Hz to 10 kHz, after each site's Diffuse Field target comes out">Sounds similar</h4>
			<ul class="similar" aria-label="Similar products">
				{#each similar as match (match.product)}
					<li>
						<button onclick={() => onpick(match.product)}>
							<span class="name">{productName(match)}</span>
							<span class="muted">{plural(match.measurements, 'measurement')}</span>
							<span class="distance" title="RMS difference in dB">{match.distance_db.toFixed(1)} dB</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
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
		font-size: 12px;
		padding: 3px 10px;
	}
	.title {
		min-width: 0;
	}
	h3 {
		margin: 0;
		font-size: 14px;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	h4 {
		margin: 6px 4px 0;
		font-size: 12px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-secondary);
	}
	.muted {
		margin: 0;
		font-size: 11.5px;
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
		border-radius: 4px;
	}
	.measurements li:hover {
		background: var(--selected);
	}
	.who {
		flex: 1;
		min-width: 0;
		font-size: 13px;
	}
	.measurer {
		color: var(--text);
		margin-right: 6px;
	}
	.detail {
		font-size: 11.5px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.source {
		flex: none;
		font-size: 12px;
		color: var(--after);
	}
	.add {
		flex: none;
		min-width: 6.5em;
		font-size: 12px;
		padding: 3px 8px;
	}
	.add[aria-disabled='true'] {
		cursor: default;
		opacity: 0.7;
	}
	.add.done {
		color: var(--after);
	}
	.similar button {
		display: flex;
		align-items: baseline;
		gap: 8px;
		width: 100%;
		text-align: left;
		background: transparent;
		border: none;
		padding: 5px 4px;
		border-radius: 4px;
		font-size: 13px;
		color: var(--text);
	}
	.similar button:hover {
		background: var(--selected);
	}
	.similar .name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.distance {
		flex: none;
		font-family: var(--font-mono);
		font-size: 12px;
		color: var(--text-secondary);
	}
</style>
