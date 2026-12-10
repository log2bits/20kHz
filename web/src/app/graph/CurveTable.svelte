<script lang="ts">
	// The curves on the graph as a table under it: each one's sound percentile, how its bass,
	// mids and treble sit against the preference bounds, and where it's from with the DF that
	// comes off it. Download and remove show on the row under the pointer. Clicking a name opens
	// its settings. Another mode's curves stay listed, faded, since they're still in the project.
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { percentileColor } from '../ui/percentileColor';
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import { curveMenu, downloadCurve } from './curveMenu';
	import { plural } from '../../lib/numberText';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { isHeadphoneKind, type DeviceKind } from '../../lib/types';

	let {
		library,
		sources,
		openId = null,
		hoveredId = $bindable(null),
		onOpenSettings,
	}: {
		library: Library;
		sources: Sources;
		openId?: string | null;
		/** The curve under the pointer, here or in the graph's key, so the graph can show it. */
		hoveredId?: string | null;
		onOpenSettings: (id: string, row: Element) => void;
	} = $props();

	const NO_VALUE = '-';
	const PERCENTILE_TITLE = 'How many products of its kind it sounds better than, in percent. Ranked by how close it sits to the middle of the preference bounds, as most people hear it.';
	/** Each range's level against the middle of the preference bounds, broad enough to read at a glance. */
	const TONE_RANGES: { name: string; range: [number, number] }[] = [
		{ name: 'Bass', range: [20, 250] },
		{ name: 'Mids', range: [250, 2000] },
		{ name: 'Treble', range: [2000, 16000] },
	];
	const toneTitle = (name: string, [from, to]: [number, number]) =>
		`${name}: how far above or below the middle of the preference bounds it sits from ${from} Hz to ${to >= 1000 ? `${to / 1000} kHz` : `${to} Hz`}, in dB. Averaged at the volume that fits best, as most people hear it.`;
	const KIND_NOUNS: Record<DeviceKind, string> = { iem: 'in-ear', over_ear: 'headphones', speaker: 'speakers' };
	const KIND_MODES: Record<DeviceKind, string> = { iem: 'In-ear', over_ear: 'Headphones', speaker: 'Speakers' };

	let fileInput = $state<HTMLInputElement | null>(null);

	/** Scores rank headphones against what people prefer, which says nothing about speakers in a room. */
	const scored = $derived(deviceMode.current !== 'speakers');

	function percentileOf(item: LibraryItem): number | null {
		if (!scored || item.kind === 'bounds' || library.needsDf(item)) return null;
		const values = library.compensatedValuesOf(item);
		const kind = library.likelyKindOf(item);
		return values && isHeadphoneKind(kind) ? sources.scores.ofCurve(values, kind) : null;
	}

	function levelsOf(item: LibraryItem): (number | null)[] {
		const values = !scored || item.kind === 'bounds' || library.needsDf(item) ? null : library.compensatedValuesOf(item);
		const kind = library.likelyKindOf(item);
		return values && isHeadphoneKind(kind) ? sources.scores.levelsOf(values, kind, TONE_RANGES.map(({ range }) => range)) : TONE_RANGES.map(() => null);
	}

	function levelText(level: number | null): string {
		return level === null ? NO_VALUE : `${level >= 0 ? '+' : ''}${level.toFixed(1)}`;
	}

	function fromOf(item: LibraryItem): string {
		if (item.kind === 'expression') return item.expression;
		if (item.average) return item.average.products === null ? `Average of ${plural(item.average.measurements, 'measurement')}` : `Average of ${plural(item.average.products, 'product')}`;
		const meta = (item.kind === 'curve' ? item.source : item.upper).curve.meta;
		// Curves made here, measured or traced, say where from. A file says nothing.
		if (item.catalogId === null) return meta.source || 'Your file';
		return meta.measurer || item.link?.label || meta.source || NO_VALUE;
	}

	function openMenu(event: MouseEvent, item: LibraryItem) {
		const row = (event.currentTarget as Element).closest('tr')!;
		const name = row.querySelector('td.name button') ?? row;
		contextMenu.open(event, curveMenu(library, item, () => onOpenSettings(item.id, name)));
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
				levels: levelsOf(item),
				needsDf: library.needsDf(item),
				df: library.dfNameOf(item),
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
				<th class="percentile" title={PERCENTILE_TITLE}>Percentile</th>
				{#each TONE_RANGES as { name, range } (name)}<th class="level" title={toneTitle(name, range)}>{name}</th>{/each}
				<th class="source">Source</th>
				<th class="tools"></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as { item, inMode, elsewhere, percentile, levels, needsDf, df, from } (item.id)}
				<tr
					data-item={item.id}
					class:selected={item.id === library.selectedId || item.id === openId}
					class:hovered={item.id === hoveredId}
					class:elsewhere={!inMode}
					title={elsewhere?.hint}
					onpointerenter={() => (hoveredId = item.id)}
					onpointerleave={() => hoveredId === item.id && (hoveredId = null)}
					oncontextmenu={(event) => openMenu(event, item)}
				>
					<td class="name">
						<button onclick={(event) => onOpenSettings(item.id, event.currentTarget)} title="Open its settings">
							<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} />
							<span>{item.name}</span>
							{#if elsewhere}<span class="quiet">{elsewhere.noun}</span>{/if}
						</button>
					</td>
					<td class="percentile numbers" style:color={percentile === null ? undefined : percentileColor(percentile)}>{percentile ?? NO_VALUE}</td>
					{#each levels as level, index (index)}<td class="level numbers">{levelText(level)}</td>{/each}
					<td class="quiet">
						{from}{#if needsDf}<span class="needs-df">pick a DF</span>{:else if df}<span class="df">{df} off</span>{/if}
					</td>
					<td class="tools">
						<button class="bare-icon tool" aria-label="Download {item.name} as text" title="Download as .txt" onclick={() => downloadCurve(library, item)}><Icon name="download" size={14} /></button>
						<button class="bare-icon tool" aria-label="Remove {item.name}" onclick={() => library.remove(item.id)}><Icon name="close" size={13} /></button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<button class="add" onclick={() => fileInput?.click()}><Icon name="file" size={14} />Add a file</button>
	<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={(event) => sources.addFiles([...(event.currentTarget.files ?? [])])} />
</div>

<style>
	/* As tall as its rows, up to a share of the screen, and never shorter than its heading and
	   a few rows. The graph takes the rest. No padding on top, so rows scrolled under the
	   heading can't show above it. */
	.curve-table {
		flex: 0 1 auto;
		min-height: calc(4 * var(--row-height) + 40px);
		max-height: 40%;
		overflow-y: auto;
		padding: 0 12px 12px 16px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		font-size: var(--size-body);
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
		width: 30%;
	}
	.percentile {
		width: 96px;
		text-align: right;
	}
	.level {
		width: 64px;
		text-align: right;
	}
	.df,
	.needs-df {
		margin-left: 8px;
	}
	.df {
		color: var(--text-off);
	}
	.needs-df {
		color: var(--accent);
	}
	.tools {
		width: 56px;
		text-align: right;
	}
	tbody tr:hover,
	.hovered,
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
	/* Only on the row under the pointer or picked, so the table reads as a list of curves. */
	.tool {
		visibility: hidden;
		color: var(--text-quiet);
	}
	tr:hover .tool,
	.hovered .tool,
	tr:focus-within .tool,
	.selected .tool {
		visibility: visible;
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
