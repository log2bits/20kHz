<script lang="ts">
	// The curves on the graph, floating over its corner. Clicking one opens its settings. During
	// a search preview it fades back and names the preview's lines instead.
	import CurvePopover from './CurvePopover.svelte';
	import Popover from '../ui/Popover.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import Icon from '../ui/Icon.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import type { ShownPreview } from './scene';

	/** The preview's curves sit back behind their average, so their swatch does too. */
	const DIMMED_PREVIEW = 'color-mix(in srgb, var(--preview) 35%, transparent)';

	let { library, sources, compensations, preview }: { library: Library; sources: Sources; compensations: NamedCurve[]; preview: ShownPreview | null } = $props();

	let openId = $state<string | null>(null);
	let anchor = $state<HTMLElement | null>(null);
	let fileInput = $state<HTMLInputElement | null>(null);
	const openItem = $derived(library.items.find((item) => item.id === openId));
	let popoverOpen = $state(false);

	function openSettings(id: string, event: MouseEvent) {
		anchor = event.currentTarget as HTMLElement;
		openId = id;
		popoverOpen = true;
	}

	$effect(() => {
		if (!popoverOpen) openId = null;
	});

	const lone = $derived(preview?.curves.curves.length === 1);
	const pickedOut = $derived(!lone && Boolean(preview?.curves.measurements.some(({ measurement }) => measurement === preview!.highlighted)));
	const highlightedName = $derived(pickedOut && preview?.highlighted != null ? (preview.measurers.get(preview.highlighted) ?? null) : null);
</script>

<div class="legend" class:dimmed={preview !== null}>
	{#each library.items as item (item.id)}
		<div class="curve" class:open={item.id === openId}>
			<button class="item" onclick={(event) => openSettings(item.id, event)}>
				<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} />
				<span class="name">{item.name}</span>
				{#if item.display !== 'solid'}<span class="quiet">{item.display}</span>{/if}
			</button>
			<button class="bare-icon remove" aria-label="Remove {item.name}" title="Remove {item.name}" onclick={() => library.remove(item.id)}><Icon name="close" size={13} /></button>
		</div>
	{/each}
	<button class="item add" onclick={() => fileInput?.click()}><Icon name="file" size={14} />Add a file</button>
	<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={(event) => sources.addFiles([...(event.currentTarget.files ?? [])])} />
</div>

{#if preview}
	<div class="legend preview-key">
		{#if lone}
			{@const measurement = preview.curves.measurements[0]?.measurement}
			<div class="item"><Swatch color="var(--preview)" thick /><span>{preview.name}</span><span class="quiet">{measurement === undefined ? '' : (preview.measurers.get(measurement) ?? '')}</span></div>
		{:else}
			{#if highlightedName}
				<div class="item"><Swatch color="var(--preview)" thick /><span>{highlightedName}</span><span class="quiet">hovered</span></div>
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
		padding: 5px 0;
		background: var(--surface-1);
		border: 1px solid var(--line-soft);
		border-radius: 5px;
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
		padding: 0 10px;
		border: 0;
		background: none;
		text-align: left;
	}
	.curve {
		display: flex;
		align-items: center;
		padding-right: 8px;
	}
	.curve .item {
		flex: 1;
		min-width: 0;
	}
	.curve:hover,
	.open,
	.add:hover {
		background: var(--surface-picked);
	}
	/* Always there, so it's easy to find, but quiet until its row is hovered. */
	.remove {
		color: var(--text-off);
	}
	.curve:hover .remove {
		color: var(--text-quiet);
	}
	.curve .remove:hover {
		color: var(--text-main);
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.quiet {
		color: var(--text-quiet);
	}
	.add {
		color: var(--text-quiet);
	}
</style>
