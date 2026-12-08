<script lang="ts">
	// The curves on the graph as a table under it: each one's sound percentile, the DF that
	// comes off it and where it's from, with its download and remove. Clicking a name opens its
	// settings. Another mode's curves stay listed, faded, since they're still in the project.
	import { percentileColor } from '../ui/percentileColor';
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import { curveText } from '../../lib/curveExport';
	import { saveText } from '../../lib/imageExport';
	import { plural } from '../../lib/numberText';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind } from '../../lib/types';

	let { library, sources, openId = null, onOpenSettings }: { library: Library; sources: Sources; openId?: string | null; onOpenSettings: (id: string, row: Element) => void } = $props();

	const NO_VALUE = '-';
	const PERCENTILE_TITLE = 'How many products of its kind it sounds better than, in percent. Ranked by how close it sits to the middle of the preference bounds, as most people hear it.';
	const KIND_NOUNS: Record<DeviceKind, string> = { iem: 'in-ear', over_ear: 'headphones' };
	const KIND_MODES: Record<DeviceKind, string> = { iem: 'In-ear', over_ear: 'Headphones' };

	let fileInput = $state<HTMLInputElement | null>(null);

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

	function download(item: LibraryItem) {
		const drawn = library.drawn.get(item.id);
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}

	const rows = $derived(
		library.items.map((item) => {
			const inMode = library.inMode(item);
			const kind = library.kindOf(item);
			return {
				item,
				inMode,
				elsewhere: inMode || !kind ? null : { noun: KIND_NOUNS[kind], hint: `Hidden here. It's ${KIND_NOUNS[kind]}, so it shows in ${KIND_MODES[kind]} and Raw.` },
				percentile: percentileOf(item),
				df: library.needsDf(item) ? 'Pick a DF' : (library.dfNameOf(item) ?? NO_VALUE),
				from: fromOf(item),
			};
		}),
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
				<th class="tools"></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as { item, inMode, elsewhere, percentile, df, from } (item.id)}
				<tr data-item={item.id} class:selected={item.id === library.selectedId || item.id === openId} class:elsewhere={!inMode} title={elsewhere?.hint}>
					<td class="name">
						<button onclick={(event) => onOpenSettings(item.id, (event.currentTarget as Element).closest('tr')!)} title="Open its settings">
							<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} />
							<span>{item.name}</span>
							{#if elsewhere}<span class="quiet">{elsewhere.noun}</span>{/if}
						</button>
					</td>
					<td class="percentile numbers" style:color={percentile === null ? undefined : percentileColor(percentile)}>{percentile ?? NO_VALUE}</td>
					<td class="quiet">{df}</td>
					<td class="quiet">{from}</td>
					<td class="tools">
						<button class="bare-icon tool" aria-label="Download {item.name} as text" title="Download as .txt" onclick={() => download(item)}><Icon name="download" size={14} /></button>
						<button class="bare-icon tool" aria-label="Remove {item.name}" title="Remove {item.name}" onclick={() => library.remove(item.id)}><Icon name="close" size={13} /></button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<button class="add" onclick={() => fileInput?.click()}><Icon name="file" size={14} />Add a file</button>
	<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={(event) => sources.addFiles([...(event.currentTarget.files ?? [])])} />
</div>

<style>
	/* Always tall enough for its heading and a few rows. On a wide window the graph gets
	   shorter, and narrower to keep its shape, rather than push the table off the bottom. */
	.curve-table {
		flex: 1 0 calc(4 * var(--row-height) + 52px);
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
	.tools {
		width: 64px;
		text-align: right;
	}
	tbody tr:hover,
	.selected {
		background: var(--surface-hover);
	}
	.quiet {
		color: var(--text-quiet);
	}
	/* Another mode's curve isn't on this graph, so it reads as off. */
	.elsewhere td,
	.elsewhere td.name button {
		color: var(--text-off);
	}
	/* Always there, so they're easy to find, but quiet until their row is hovered. */
	.tool {
		color: var(--text-off);
	}
	tr:hover .tool {
		color: var(--text-quiet);
	}
	tr .tool:hover {
		color: var(--text-main);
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
	.add {
		display: flex;
		align-items: center;
		gap: 8px;
		height: var(--row-height);
		padding: 0 8px;
		border: 0;
		background: none;
		color: var(--text-quiet);
	}
	.add:hover {
		color: var(--text-main);
	}
</style>
