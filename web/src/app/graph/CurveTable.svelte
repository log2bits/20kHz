<script lang="ts">
	// The curves on the graph as a table under it: each one's sound percentile, the DF that
	// comes off it and where it's from. Clicking a name opens its settings in the legend.
	import { percentileColor } from '../ui/percentileColor';
	import Swatch from '../ui/Swatch.svelte';
	import { plural } from '../../lib/numberText';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	const NO_VALUE = '-';
	const PERCENTILE_TITLE = 'How many products of its kind it sounds better than, in percent. Ranked by how close it sits to the middle of the preference bounds, as most people hear it.';

	function percentileOf(item: LibraryItem): number | null {
		if (item.kind === 'bounds' || library.needsDf(item)) return null;
		const values = library.compensatedValuesOf(item);
		return values ? sources.scores.ofCurve(values, library.likelyKindOf(item)) : null;
	}

	function fromOf(item: LibraryItem): string {
		if (item.kind === 'expression') return item.expression;
		if (item.average) return item.average.products === null ? `Average of ${plural(item.average.measurements, 'measurement')}` : `Average of ${plural(item.average.products, 'product')}`;
		const meta = (item.kind === 'curve' ? item.source : item.upper).curve.meta;
		if (item.catalogId === null) return 'Your file';
		return meta.measurer || item.link?.label || meta.source || NO_VALUE;
	}

	const rows = $derived(
		library.items
			.filter((item) => library.inMode(item))
			.map((item) => ({ item, percentile: percentileOf(item), df: library.needsDf(item) ? 'Pick a DF' : (library.dfNameOf(item) ?? NO_VALUE), from: fromOf(item) })),
	);
</script>

<div class="curve-table">
	<table>
		<thead>
			<tr>
				<th class="name">Curve</th>
				<th class="percentile" title={PERCENTILE_TITLE}>Sound percentile</th>
				<th>DF</th>
				<th>From</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as { item, percentile, df, from } (item.id)}
				<tr class:selected={item.id === library.selectedId}>
					<td class="name">
						<button onclick={() => (library.settingsRequest = item.id)} title="Open its settings">
							<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} />
							<span>{item.name}</span>
						</button>
					</td>
					<td class="percentile numbers" style:color={percentile === null ? undefined : percentileColor(percentile)}>{percentile ?? NO_VALUE}</td>
					<td class="quiet">{df}</td>
					<td class="quiet">{from}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.curve-table {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 4px 12px 12px 16px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		font-size: 13px;
	}
	th {
		position: sticky;
		top: 0;
		height: var(--row-height);
		padding: 0 8px;
		background: var(--surface-0);
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-quiet);
		font-weight: 400;
		text-align: left;
	}
	td {
		height: var(--row-height);
		padding: 0 8px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name {
		width: 40%;
	}
	.percentile {
		width: 120px;
		text-align: right;
	}
	tbody tr:hover,
	.selected {
		background: var(--surface-hover);
	}
	.quiet {
		color: var(--text-quiet);
	}
	td.name button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		text-align: left;
	}
	td.name span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
