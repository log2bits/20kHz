<script lang="ts">
	// Compare's side panel: the curves on the graph, one short row each. Their percentile and how
	// they sound are in the card that opens on hover. New curves come from the Library or a file.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import AddFileButton from '../library/AddFileButton.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import CurveRow from './CurveRow.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let {
		library,
		sources,
		workspaces,
		player,
		hoveredId = $bindable(null),
		onlibrary,
	}: { library: Library; sources: Sources; workspaces: Workspaces; player: Player; hoveredId?: string | null; onlibrary: () => void } = $props();
</script>

<aside class="dock" aria-label="Curves on the graph">
	<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
	<div class="heading">
		<span>On the graph</span>
		<AddFileButton {sources} />
	</div>
	<div class="rows" role="list">
		{#each library.items as item (item.id)}
			<CurveRow {item} {library} {sources} bind:hoveredId />
		{:else}
			<p class="note">Nothing on the graph yet.</p>
		{/each}
		<button class="text-button find" onclick={onlibrary}>Find more in the Library</button>
	</div>
	<PlayerDock {player} />
</aside>

<style>
	.dock {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: var(--surface-1);
	}
	.heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 4px 8px 4px 16px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.rows {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 8px 12px;
	}
	.note {
		margin: 4px 8px;
		color: var(--text-quiet);
	}
	.find {
		margin: 8px 8px 0;
	}
</style>
