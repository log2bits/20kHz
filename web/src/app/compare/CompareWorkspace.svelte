<script lang="ts">
	// Compare: the curves on the graph listed short in the side panel, and the graph with all the
	// room it can have. It draws the same curves as the Library.
	import CompareDock from './CompareDock.svelte';
	import CurvesView from '../graph/CurvesView.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Preview } from '../library/preview.svelte';
	import type { NamedCurve } from '../../lib/types';

	let {
		library,
		sources,
		preview,
		workspaces,
		player,
		compensations,
		onlibrary,
	}: { library: Library; sources: Sources; preview: Preview; workspaces: Workspaces; player: Player; compensations: NamedCurve[]; onlibrary: () => void } = $props();

	let hoveredId = $state<string | null>(null);
</script>

<CompareDock {library} {sources} {workspaces} {player} bind:hoveredId {onlibrary} />
<CurvesView {library} {sources} {preview} {player} {workspaces} {compensations} table={false} bind:hoveredId />
