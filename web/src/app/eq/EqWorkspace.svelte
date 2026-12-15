<script lang="ts">
	// The EQ screen: every control in the column on the left, and the graph in the middle. The
	// filters open as a table in a floating window from the Filters button over the graph. Export and import open as floating panels.
	import EqGraph from './EqGraph.svelte';
	import PresetColumn from './PresetColumn.svelte';
	import ExportPopover from './ExportPopover.svelte';
	import ImportPopover from './ImportPopover.svelte';
	import type { GoalChoices } from './goalChoices.svelte';
	import type { ShownLines } from './eqLines';
	import type { Library } from '../../lib/library.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';

	let {
		studio,
		setup,
		library,
		sources,
		workspaces,
		player,
		editor,
		goals,
		shown = $bindable(),
		onblind,
		blank = false,
	}: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; player: Player; editor: PresetEditor; goals: GoalChoices; shown: ShownLines; blank?: boolean; onblind: (anchor: Element) => void } = $props();

	/** One floating panel at a time, beside the button that opened it. */
	let panel = $state<{ kind: 'export' | 'import'; anchor: HTMLElement } | null>(null);
	const isOpen = (kind: 'export' | 'import') => panel?.kind === kind;
	function toggle(kind: 'export' | 'import', anchor: HTMLElement) {
		panel = isOpen(kind) ? null : { kind, anchor };
	}
	function closer(kind: 'export' | 'import') {
		return (open: boolean) => {
			if (!open && isOpen(kind)) panel = null;
		};
	}
</script>

<div class="eq-workspace">
	<PresetColumn {library} {sources} {goals} {editor} {studio} {setup} {player} onimport={(anchor) => toggle('import', anchor)} onexport={(anchor) => toggle('export', anchor)} {onblind} />
	<main class="center">
		<EqGraph {library} {studio} {setup} {player} {editor} {blank} bind:shown />
	</main>
</div>

<ExportPopover {studio} anchor={panel?.anchor ?? null} bind:open={() => isOpen('export'), closer('export')} />
<ImportPopover {editor} anchor={panel?.anchor ?? null} bind:open={() => isOpen('import'), closer('import')} />

<style>
	.eq-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.center {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
</style>
