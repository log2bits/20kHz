<script lang="ts">
	// The EQ screen: the headphone and its presets on the left, and the picked preset in the
	// middle with its header, the graph and its filters. Auto EQ, export and import open as
	// floating panels.
	import EqGraph from './EqGraph.svelte';
	import PresetColumn from './PresetColumn.svelte';
	import PresetHeader from './PresetHeader.svelte';
	import FilterList from './FilterList.svelte';
	import AutoEqPanel from './AutoEqPanel.svelte';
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
		onopendb,
		onblind,
	}: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; player: Player; editor: PresetEditor; goals: GoalChoices; shown: ShownLines; onopendb: () => void; onblind: () => void } = $props();

	/** One floating panel at a time, beside the button that opened it. */
	let panel = $state<{ kind: 'autoEq' | 'export' | 'import'; anchor: HTMLElement } | null>(null);
	const isOpen = (kind: 'autoEq' | 'export' | 'import') => panel?.kind === kind;
	function toggle(kind: 'autoEq' | 'export' | 'import', anchor: HTMLElement) {
		panel = isOpen(kind) ? null : { kind, anchor };
	}
	function closer(kind: 'autoEq' | 'export' | 'import') {
		return (open: boolean) => {
			if (!open && isOpen(kind)) panel = null;
		};
	}
</script>

<div class="eq-workspace">
	<PresetColumn {library} {goals} {editor} {workspaces} {onopendb} onimport={(anchor) => toggle('import', anchor)} {onblind} />
	<main class="center">
		<PresetHeader {library} {studio} {editor} onautoeq={(anchor) => toggle('autoEq', anchor)} onexport={(anchor) => toggle('export', anchor)} />
		<EqGraph {library} {studio} {player} {editor} bind:shown />
		{#if editor.device}
			<div class="filters">
				<FilterList {studio} {setup} />
			</div>
		{/if}
	</main>
</div>

<AutoEqPanel {library} {goals} {editor} {studio} {setup} anchor={panel?.anchor ?? null} bind:open={() => isOpen('autoEq'), closer('autoEq')} />
<ExportPopover {studio} anchor={panel?.anchor ?? null} bind:open={() => isOpen('export'), closer('export')} />
<ImportPopover {editor} anchor={panel?.anchor ?? null} bind:open={() => isOpen('import'), closer('import')} />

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
	.filters {
		flex: none;
		max-height: 40%;
		overflow-y: auto;
		margin-left: var(--space-5);
		border-top: 1px solid var(--line-soft);
	}
	/* The strip sits flush under the graph, so its section keeps only the space inside it. */
	.filters :global(section) {
		padding-left: 0;
		padding-right: 0;
	}
</style>
