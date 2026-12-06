<script lang="ts">
	// The side panel's Curves tab: everything on the graph, one two-line row each. The first
	// line has its color, its name and a button to remove it. The second has its tag, the DF
	// it's drawn without, what it's for and a button for its settings.
	import Icon from '../../ui/Icon.svelte';
	import Badge from '../../ui/Badge.svelte';
	import CurvePanel from './CurvePanel.svelte';
	import { measureScrollbar } from '../../ui/scroll';
	import { CUSTOM_COMPENSATION, DISPLAY_CYCLE, DISPLAY_LABELS, NO_COMPENSATION, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';

	let { library, sources, compensations }: { library: Library; sources: Sources; compensations: NamedCurve[] } = $props();

	/** How many dashes ring the target's dot. */
	const SWATCH_DASHES = 5;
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
		const converted = convertedTitle(item);
		if (converted) badges.push({ text: 'As 5128', tone: 'muted', title: converted });
		return badges;
	}

	/** Why the curve reads like a 5128, when it's been converted to one. */
	function convertedTitle(item: LibraryItem): string | null {
		const converted = item.average?.converted.reduce((sum, { count }) => sum + count, 0) ?? 0;
		if (converted > 0) return `${converted} of the ${item.average!.measurements} measurements it was made from were converted to read like a B&K 5128`;
		const conversion = library.conversionOf(item);
		if (!conversion || !library.isConverted(item)) return null;
		const from = compensations.find((compensation) => compensation.id === conversion.from)?.name ?? conversion.from;
		const basis = conversion.products ? `from ${conversion.products} headphones measured both ways` : 'by the gap between two DFs for the 5128';
		return `Converted after the ${from} to read like a B&K 5128, ${basis}. Turn it off in its settings or above the graph.`;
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
						<svg class="swatch {item.display}" class:dashed={item.id === library.eq.targetId} class:band={item.kind === 'bounds'} style:--swatch={library.colorOf(item)} viewBox="0 0 8 8" aria-hidden="true">
								<circle cx="4" cy="4" r="3.25" pathLength={SWATCH_DASHES} />
							</svg>
					</button>
					<span class="row-name" title={item.name}>{item.name}</span>
					<button class="row-button remove" onclick={() => library.remove(item.id)} aria-label="Remove {item.name}" title="Remove">
						<Icon name="cross" size={12} />
					</button>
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
					<span class="details">
						<Badge text="c{item.tag}" tone="faint" title="Its name in expressions" name />
						{#if dfOf(item)}{@const df = dfOf(item)!}<Badge text={df.text} tone="faint" title={df.title} />{/if}
						{#each badgesOf(item) as badge (badge.text)}<Badge {...badge} />{/each}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if library.error}<p class="panel-error">{library.error}</p>{/if}

{#if openItem}
	{#key openItem.id}
		<CurvePanel {library} {sources} {compensations} item={openItem} anchor={settingsButtons[openItem.id] ?? null} bind:open={() => true, (isOpen) => !isOpen && (library.openId = null)} />
	{/key}
{/if}

<style>
	.curve-rows {
		--row-columns: auto minmax(0, 1fr) auto;
		flex: 0 1 auto;
		min-height: 0;
	}
	.hidden-curve .swatch-button,
	.hidden-curve .row-name {
		opacity: var(--disabled-opacity);
	}
	.swatch-button {
		grid-area: 1 / 1;
		justify-self: center;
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
	/* A dot in the curve's color. The target is a dashed ring, and bounds a filled ring like
	   their band on the graph. Its path length is one unit per dash, so the dashes come out even.
	   It's nudged up to center on the name's letters rather than its line, and right toward it. */
	.swatch {
		width: 8px;
		height: 8px;
		overflow: visible;
		translate: 2px -1px;
	}
	.swatch circle {
		fill: var(--swatch);
		stroke: var(--swatch);
		stroke-width: 1.5;
	}
	.swatch.dashed circle {
		fill: none;
		stroke-dasharray: 0.6 0.4;
	}
	.swatch.band circle {
		fill: color-mix(in srgb, var(--swatch) 30%, transparent);
		stroke-width: 1;
	}
	.swatch.faint {
		opacity: 0.35;
	}
	.remove:hover:not(:disabled) {
		color: var(--danger);
	}
	/* Two lines. The color, the name and remove on top. The tags and settings under them. */
	.curve-rows > li {
		height: auto;
		grid-template-rows: var(--pill-height) var(--pill-height);
		row-gap: 2px;
		padding-block: var(--curve-row-padding);
		--curve-row-padding: 5px;
	}
	.curve-rows .row-name {
		grid-area: 1 / 2;
	}
	.remove {
		grid-area: 1 / 3;
	}
	.settings {
		grid-area: 2 / 3;
	}
	/* The pills start at the row's edge, under the dot, since that line has room to spare. */
	.details {
		grid-area: 2 / 1 / auto / span 2;
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		overflow: hidden;
	}
</style>
