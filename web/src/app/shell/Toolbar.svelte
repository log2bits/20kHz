<script lang="ts">
	// The strip under the top bar. Search sits over the library, and what the graph is drawn
	// for sits right beside it over the graph, since switching one usually means searching again.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import SearchField from '../library/SearchField.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import type { Workspace } from './Header.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	const PLACEHOLDERS = {
		headphones: 'Search headphones, brands, targets',
		iem: 'Search in-ears, brands, targets',
		raw: 'Search targets, ear responses',
	};

	let { workspace, workspaces, query = $bindable('') }: { workspace: Workspace; workspaces: Workspaces; query?: string } = $props();
</script>

<div class="toolbar">
	<div class="over-dock">
		{#if workspace === 'compare'}
			<SearchField bind:query placeholder={PLACEHOLDERS[deviceMode.current]} />
		{/if}
	</div>
	<div class="over-graph">
		<span class="quiet">Drawn for</span>
		<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
	</div>
</div>

<style>
	.toolbar {
		height: var(--toolbar-height);
		flex: none;
		display: flex;
		background: var(--surface-1);
		border-bottom: 1px solid var(--line-soft);
	}
	.over-dock {
		width: var(--dock-width);
		flex: none;
		display: flex;
		align-items: center;
		padding: 0 10px;
		border-right: 1px solid var(--line-soft);
	}
	.over-dock > :global(*) {
		flex: 1;
	}
	.over-graph {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
	}
	.quiet {
		color: var(--text-quiet);
		font-size: 13px;
	}
</style>
