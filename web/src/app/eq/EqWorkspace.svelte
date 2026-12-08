<script lang="ts">
	// The EQ workspace: the graph with a handle per filter, and the EQ's settings, result and
	// filters on the left, where the DB keeps the library. It EQs the curves of the mode picked
	// in the DB.
	import EqGraph from './EqGraph.svelte';
	import EqPanel from './EqPanel.svelte';
	import type { ShownLines } from './eqLines';
	import type { Library } from '../../lib/library.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { studio, setup, library, sources, workspaces, player, shown = $bindable(), onopendb }: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; player: Player; shown: ShownLines; onopendb: () => void } = $props();
</script>

<div class="eq-workspace">
	<EqPanel {studio} {setup} {library} {sources} {workspaces} {onopendb} />
	<main class="center">
		<EqGraph {library} {studio} {player} bind:shown />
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
		padding: 0 12px 0 0;
		overflow: hidden;
	}
</style>
