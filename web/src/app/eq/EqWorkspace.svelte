<script lang="ts">
	// The EQ workspace: the graph with a handle per filter and the filter table under it, and
	// the EQ's settings and result on the left, where Compare keeps the library. It EQs the curves of the mode picked in Compare.
	import EqGraph from './EqGraph.svelte';
	import EqPanel from './EqPanel.svelte';
	import FilterTable from './FilterTable.svelte';
	import type { ShownLines } from './eqLines';
	import type { Library } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let { studio, setup, library, sources, workspaces, shown = $bindable() }: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; shown: ShownLines } = $props();
</script>

<div class="eq-workspace">
	<EqPanel {studio} {setup} {library} {sources} {workspaces} />
	<main class="center">
		<EqGraph {library} {studio} bind:shown />
		<FilterTable {studio} {setup} />
	</main>
</div>

<style>
	.eq-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.center {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 8px 12px 0 0;
		overflow: hidden;
	}
</style>
