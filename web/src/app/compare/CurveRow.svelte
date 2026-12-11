<script lang="ts">
	// One curve on the graph, as Compare lists it. Clicking it shows or hides its line, the "..."
	// opens its menu, and hovering it opens its card.
	import Swatch from '../ui/Swatch.svelte';
	import Icon from '../ui/Icon.svelte';
	import CurveStats from './CurveStats.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import { curveMenu } from '../graph/curveMenu';
	import { KIND_TAGS } from '../graph/curveFacts';
	import { StatsHover } from '../library/statsHover.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { item, library, sources, hoveredId = $bindable(null) }: { item: LibraryItem; library: Library; sources: Sources; hoveredId?: string | null } = $props();

	/** A hidden curve's swatch, faint enough to read as off. As the graph's key draws it. */
	const HIDDEN_SWATCH_OPACITY = 0.18;

	const stats = new StatsHover();
	let row = $state<HTMLElement | null>(null);
	const inMode = $derived(library.inMode(item));
	const hidden = $derived(item.display === 'hidden');
	const kind = $derived(library.kindOf(item));
	const elsewhere = $derived(!inMode && kind ? KIND_TAGS[kind] : null);

	function openMenu(event: MouseEvent) {
		event.preventDefault();
		stats.leave();
		contextMenu.open(event, curveMenu(library, item, () => (library.settingsRequest = item.id)));
	}

	function enter() {
		hoveredId = item.id;
		stats.enter();
	}

	function leave() {
		if (hoveredId === item.id) hoveredId = null;
		stats.leave();
	}
</script>

<div bind:this={row} class="row" class:off={hidden || !inMode} class:hovered={hoveredId === item.id} role="listitem" onpointerenter={enter} onpointerleave={leave} oncontextmenu={openMenu}>
	<button class="name" title={hidden ? 'Show it' : 'Hide it'} onclick={() => library.change(item.id, { display: hidden ? 'solid' : 'hidden' })} onfocus={stats.enter} onblur={stats.leave}>
		<Swatch color={library.colorOf(item)} dashed={item.dashed || item.id === library.eq.targetId} band={item.kind === 'bounds'} opacity={hidden ? HIDDEN_SWATCH_OPACITY : 1} />
		<span class="label">{item.name}</span>
	</button>
	{#if elsewhere}<span class="state">{elsewhere}</span>{:else if hidden}<span class="state">hidden</span>{/if}
	<button class="bare-icon more" aria-label="{item.name}'s menu" onclick={openMenu}><Icon name="more" size={14} /></button>
</div>
<CurveStats {item} {library} {sources} anchor={row} hover={stats} />

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 30px;
		padding: 0 4px 0 8px;
		border-radius: var(--radius-control);
	}
	.row.hovered {
		background: var(--surface-2);
	}
	.name {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		border: 0;
		padding: 0;
		background: none;
		color: var(--text-main);
		font-size: var(--size-body);
		text-align: left;
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.off .label {
		color: var(--text-off);
	}
	.state {
		flex: none;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.more {
		flex: none;
		opacity: 0;
	}
	.row:hover .more,
	.more:focus-visible {
		opacity: 1;
	}
</style>
