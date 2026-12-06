<script lang="ts">
	// Everything on the graph, one two-line row each. The first line has its line, its tag, its
	// name and buttons for its settings and to remove it. The second has the DF it's drawn
	// without and what it's for.
	import Panel from '../../ui/Panel.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import Icon from '../../ui/Icon.svelte';
	import Badge from '../../ui/Badge.svelte';
	import CurvePanel from './CurvePanel.svelte';
	import { focusSearch } from '../top/searchBox';
	import { measureScrollbar } from '../../ui/scroll';
	import { CUSTOM_COMPENSATION, DISPLAY_CYCLE, DISPLAY_LABELS, NO_COMPENSATION, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';

	let { library, sources, compensations }: { library: Library; sources: Sources; compensations: NamedCurve[] } = $props();

	let settingsButtons = $state<Record<string, HTMLButtonElement>>({});

	function nextDisplay(item: LibraryItem): string {
		return DISPLAY_LABELS[DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(item.display) + 1) % DISPLAY_CYCLE.length]].toLowerCase();
	}

	/** The pills after a name: what the curve is for, and anything wrong with it. */
	function badgesOf(item: LibraryItem): { text: string; tone: 'accent' | 'muted' | 'faint' | 'warning' | 'danger'; title: string }[] {
		const badges: ReturnType<typeof badgesOf> = [];
		if (item.id === library.eq.measurementId) badges.push({ text: 'EQ', tone: 'accent', title: 'The EQ moves this curve toward the target' });
		if (item.id === library.eq.targetId) badges.push({ text: 'Target', tone: 'muted', title: 'The EQ aims for this' });
		if (item.id === library.flatId) badges.push({ text: 'Flat', tone: 'faint', title: 'Drawn flat, with the others relative to it' });
		const error = item.kind === 'expression' ? library.drawn.get(item.id)?.error : undefined;
		if (error) badges.push({ text: 'Error', tone: 'danger', title: error });
		if (item.dfStatus?.kind === 'unknown' && item.dfStatus.df === item.df) badges.push({ text: 'Raw', tone: 'warning', title: item.dfStatus.text });
		return badges;
	}

	/** The DF taken off the curve. Expressions are worked out from other curves, so they have none. */
	function dfOf(item: LibraryItem): { text: string; title: string } | null {
		if (item.kind === 'expression') return null;
		if (item.df === NO_COMPENSATION) return { text: 'No DF', title: 'Drawn as loaded, with no DF taken off' };
		if (item.df === CUSTOM_COMPENSATION) return { text: 'Custom DF', title: item.customDf?.note ?? 'An uploaded DF curve' };
		const df = compensations.find((compensation) => compensation.id === item.df);
		return { text: df?.name ?? item.df, title: df?.note ?? 'The DF taken off this curve' };
	}

	function pick(id: string) {
		library.selectedId = library.selectedId === id ? null : id;
	}

	function toggleSettings(id: string) {
		library.openId = library.openId === id ? null : id;
	}

	/** Brings a curve's row into view when it's picked on the graph. */
	function scrollWhenSelected(id: string) {
		return (row: HTMLElement) => {
			if (library.selectedId === id) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		};
	}

	const openItem = $derived(library.find(library.openId));
</script>

<Panel title="Curves" help="curves" count={library.items.length}>
	{#snippet actions()}
		<IconButton icon="plus" label="Add a curve" title="Add a curve from the search box" onclick={focusSearch} />
	{/snippet}
	{#if library.items.length === 0}
		<p class="panel-note">Search above for headphones, targets and DF curves, or drop your own files anywhere.</p>
	{:else}
		<ul class="row-list scroll-list curve-rows" {@attach measureScrollbar}>
			{#each library.items as item (item.id)}
				<li class:selected={library.selectedId === item.id} class:hidden-curve={item.display === 'hidden'} {@attach scrollWhenSelected(item.id)}>
					<button class="row-hit" onclick={() => pick(item.id)} aria-pressed={library.selectedId === item.id} aria-label="Pick {item.name} on the graph"></button>
					<button
						class="swatch-button"
						onclick={() => library.cycleDisplay(item.id)}
						aria-label="{item.name} is {DISPLAY_LABELS[item.display].toLowerCase()}. Make it {nextDisplay(item)}"
						title="{DISPLAY_LABELS[item.display]}. Click for {nextDisplay(item)}."
					>
						<span class="swatch {item.display}" class:dashed={item.id === library.eq.targetId} class:band={item.kind === 'bounds'} style:--swatch={library.colorOf(item)}></span>
					</button>
					<span class="tag" title="Its name in expressions">c{item.tag}</span>
					<span class="row-name" title={item.name}>{item.name}</span>
					<button
						bind:this={settingsButtons[item.id]}
						class="row-button settings"
						onclick={() => toggleSettings(item.id)}
						aria-pressed={library.openId === item.id}
						aria-label="Settings for {item.name}"
						title="Settings"
					>
						<Icon name="sliders" size={12} />
					</button>
					<button class="row-button remove" onclick={() => library.remove(item.id)} aria-label="Remove {item.name}" title="Remove">
						<Icon name="cross" size={12} />
					</button>
					<span class="details">
						{#if dfOf(item)}{@const df = dfOf(item)!}<Badge text={df.text} tone="faint" title={df.title} />{/if}
						{#each badgesOf(item) as badge (badge.text)}<Badge {...badge} />{/each}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if library.error}<p class="panel-error">{library.error}</p>{/if}
</Panel>

{#if openItem}
	{#key openItem.id}
		<CurvePanel {library} {sources} {compensations} item={openItem} anchor={settingsButtons[openItem.id] ?? null} bind:open={() => true, (isOpen) => !isOpen && (library.openId = null)} />
	{/key}
{/if}

<style>
	.curve-rows {
		--row-columns: auto auto minmax(0, 1fr) auto auto;
		flex: 0 1 auto;
		min-height: 0;
	}
	.hidden-curve .swatch-button,
	.hidden-curve .row-name {
		opacity: var(--disabled-opacity);
	}
	.swatch-button {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
		padding: 0;
		border: none;
		background: none;
	}
	.swatch-button:hover:not(:disabled) {
		background: none;
	}
	.swatch {
		width: 12px;
		border-top: 2.5px solid var(--swatch);
	}
	.swatch.dashed {
		border-top-style: dashed;
	}
	.swatch.band {
		height: 8px;
		border: 1px solid var(--swatch);
		border-radius: 2px;
		background: color-mix(in srgb, var(--swatch) 30%, transparent);
	}
	.swatch.faint {
		opacity: 0.35;
	}
	.tag {
		color: var(--faint);
		font-size: var(--text-small);
	}
	.remove:hover:not(:disabled) {
		color: var(--danger);
	}
	/* Two lines: the name, then the details under it. The buttons sit centered across both. */
	.curve-rows > li {
		height: auto;
		grid-template-rows: var(--pill-height) var(--pill-height);
		row-gap: 2px;
		padding-block: var(--curve-row-padding);
		--curve-row-padding: 5px;
	}
	.tag {
		grid-area: 1 / 2;
	}
	.curve-rows .row-name {
		grid-area: 1 / 3;
	}
	.settings {
		grid-area: 1 / 4 / span 2;
	}
	.remove {
		grid-area: 1 / 5 / span 2;
	}
	.details {
		grid-area: 2 / 2 / auto / 4;
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		overflow: hidden;
	}

</style>
