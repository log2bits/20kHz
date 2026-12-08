<script lang="ts">
	// The curves on the graph, floating over its corner. Clicking one or its sliders opens its
	// settings. During
	// a search preview it fades back and names the preview's lines instead.
	import CurvePopover from './CurvePopover.svelte';
	import HeardViewSwitch from './HeardViewSwitch.svelte';
	import Popover from '../ui/Popover.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import Icon from '../ui/Icon.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import { curveText } from '../../lib/curveExport';
	import { saveText } from '../../lib/imageExport';
	import { DISPLAY_CYCLE, DISPLAY_LABELS, type Display, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind, NamedCurve } from '../../lib/types';
	import { FAINT_OPACITY, type ShownPreview } from './scene';

	/** The preview's curves sit back behind their average, so their swatch does too. */
	const DIMMED_PREVIEW = 'color-mix(in srgb, var(--preview) 35%, transparent)';
	const KIND_NOUNS: Record<DeviceKind, string> = { iem: 'in-ear', over_ear: 'headphones' };
	const KIND_MODES: Record<DeviceKind, string> = { iem: 'In-ear', over_ear: 'Headphones' };
	/** A hidden curve's swatch stays, faint enough to read as off, so it can be clicked back on. */
	const HIDDEN_SWATCH_OPACITY = 0.18;
	const SWATCH_OPACITY: Record<Display, number> = { solid: 1, faint: FAINT_OPACITY, hidden: HIDDEN_SWATCH_OPACITY };

	function nextDisplay(display: Display): Display {
		return DISPLAY_CYCLE[(DISPLAY_CYCLE.indexOf(display) + 1) % DISPLAY_CYCLE.length];
	}

	function download(item: LibraryItem) {
		const drawn = library.drawn.get(item.id);
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}

	let { library, sources, compensations, preview }: { library: Library; sources: Sources; compensations: NamedCurve[]; preview: ShownPreview | null } = $props();

	let openId = $state<string | null>(null);
	let anchor = $state<HTMLElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	const openItem = $derived(library.items.find((item) => item.id === openId));
	let popoverOpen = $state(false);

	/** Opens a curve's settings beside its row, or closes them if they're already open. */
	function toggleSettings(id: string, event: MouseEvent) {
		if (popoverOpen && openId === id) {
			popoverOpen = false;
			return;
		}
		anchor = (event.currentTarget as HTMLElement).closest('.curve');
		openId = id;
		popoverOpen = true;
	}

	$effect(() => {
		if (!popoverOpen) openId = null;
	});

	let rowsElement = $state<HTMLElement | null>(null);
	// A curve added with no DF opens its settings, where the DF is picked, and so does a row
	// clicked in the curve table.
	$effect(() => {
		const id = library.settingsRequest;
		if (!id || !rowsElement) return;
		const row = rowsElement.querySelector<HTMLElement>(`[data-item="${id}"]`);
		if (!row) return;
		library.settingsRequest = null;
		anchor = row;
		openId = id;
		popoverOpen = true;
	});

	const lone = $derived(preview?.curves.curves.length === 1);
	const highlightedName = $derived(
		lone || preview?.highlighted == null ? null : (preview.curves.curves.find(({ measurement }) => measurement === preview!.highlighted)?.label ?? null),
	);
</script>

<div bind:this={rowsElement} class="legend" class:dimmed={preview !== null}>
	<HeardViewSwitch />
	{#each library.items as item (item.id)}
		{@const inMode = library.inMode(item)}
		<div data-item={item.id} class="curve" class:open={item.id === openId} class:out-of-mode={!inMode} title={inMode ? undefined : `Hidden here. It's ${KIND_NOUNS[library.kindOf(item)!]}, so it shows in ${KIND_MODES[library.kindOf(item)!]} and Raw.`}>
			<button class="swatch" class:off={item.display === 'hidden'} aria-label="{DISPLAY_LABELS[item.display]}. Click for {DISPLAY_LABELS[nextDisplay(item.display)].toLowerCase()}" title="{DISPLAY_LABELS[item.display]}. Click for {DISPLAY_LABELS[nextDisplay(item.display)].toLowerCase()}" onclick={() => library.cycleDisplay(item.id)}>
				<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} opacity={SWATCH_OPACITY[inMode ? item.display : 'hidden']} />
			</button>
			<button class="item" class:off={item.display === 'hidden'} onclick={(event) => toggleSettings(item.id, event)}>
				<span class="name">{item.name}</span>
				{#if !inMode}<span class="quiet">{KIND_NOUNS[library.kindOf(item)!]}</span>{:else if library.needsDf(item)}<span class="quiet">pick a DF</span>{/if}
			</button>
			<button class="bare-icon tool" aria-label="Download {item.name} as text" title="Download as .txt" onclick={() => download(item)}><Icon name="download" size={14} /></button>
			<button class="bare-icon tool" aria-label="Settings for {item.name}" title="Settings" onclick={(event) => toggleSettings(item.id, event)}><Icon name="sliders" size={14} /></button>
			<button class="bare-icon tool" aria-label="Remove {item.name}" title="Remove {item.name}" onclick={() => library.remove(item.id)}><Icon name="close" size={13} /></button>
		</div>
	{/each}
	<button class="item add" onclick={() => fileInput?.click()}><Icon name="file" size={14} />Add a file</button>
	<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={(event) => sources.addFiles([...(event.currentTarget.files ?? [])])} />
</div>

{#if preview}
	<div class="legend preview-key">
		{#if lone}
			{@const [curve] = preview.curves.curves}
			<div class="item"><Swatch color="var(--preview)" thick /><span>{preview.name}</span><span class="quiet">{curve.measurement === null ? '' : curve.label}</span></div>
		{:else}
			{#if highlightedName}
				<div class="item"><Swatch color="var(--preview)" thick /><span>{highlightedName}</span><span class="quiet">measurement</span></div>
			{:else}
				<div class="item"><Swatch color="var(--preview)" thick /><span>{preview.name}</span><span class="quiet">average</span></div>
			{/if}
			<div class="item"><Swatch color={DIMMED_PREVIEW} /><span class="quiet">{preview.curves.of}</span></div>
		{/if}
	</div>
{/if}

<Popover bind:open={popoverOpen} {anchor} label="Curve settings" width={320}>
	{#if openItem}<CurvePopover item={openItem} {library} {sources} {compensations} />{/if}
</Popover>

<style>
	.legend {
		position: absolute;
		left: 16px;
		top: 16px;
		z-index: 2;
		display: flex;
		flex-direction: column;
		max-width: 340px;
		padding: 5px;
		background: var(--surface-1);
		border-radius: var(--radius-floating);
		font-size: 13.5px;
		transition: opacity 120ms ease;
	}
	.dimmed {
		opacity: 0.35;
	}
	.preview-key {
		left: auto;
		right: 56px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		text-align: left;
	}
	.curve {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-right: 8px;
		border-radius: var(--radius-control);
	}
	.curve .item {
		flex: 1;
		min-width: 0;
		padding-left: 0;
	}
	/* The swatch is its own button, so a click on the line changes how it's drawn. */
	.swatch {
		display: flex;
		align-items: center;
		align-self: stretch;
		padding: 0 4px 0 8px;
		border: 0;
		border-radius: var(--radius-control) 0 0 var(--radius-control);
		background: none;
	}
	.off {
		color: var(--text-off);
	}
	.curve:hover,
	.open,
	.add:hover {
		background: var(--surface-picked);
	}
	/* Always there, so they're easy to find, but quiet until their row is hovered. */
	.tool {
		color: var(--text-off);
	}
	.curve:hover .tool {
		color: var(--text-quiet);
	}
	.curve .tool:hover {
		color: var(--text-main);
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.quiet {
		color: var(--text-quiet);
		white-space: nowrap;
	}
	/* Another mode's curve stays listed, faded, since it's still in the project. */
	.out-of-mode .item {
		color: var(--text-off);
	}
	.add {
		color: var(--text-quiet);
	}
</style>
