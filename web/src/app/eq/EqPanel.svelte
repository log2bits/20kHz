<script lang="ts">
	// The EQ workspace's left side, top to bottom in the order you'd set an EQ up: what to EQ
	// toward what, the software it's for, and how well it fits with the ways to take it home.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import Menu, { type MenuItem } from '../ui/Menu.svelte';
	import ExportPopover from './ExportPopover.svelte';
	import GoalSection from './GoalSection.svelte';
	import ImportPopover from './ImportPopover.svelte';
	import ResultSection from './ResultSection.svelte';
	import FilterList from './FilterList.svelte';
	import SoftwareSection from './SoftwareSection.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, setup, library, sources, workspaces, onopendb }: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces; onopendb: () => void } = $props();

	let showExport = $state(false);
	let showImport = $state(false);
	let exportButton = $state<HTMLButtonElement | null>(null);
	let importButton = $state<HTMLButtonElement | null>(null);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	const moreActions = $derived<MenuItem[]>([
		{ label: 'Add result as a curve', title: 'Add the curve with this EQ on to the DB', disabled: !canAdd, run: () => library.addFromEq('after') },
		{ label: 'Add EQ curve', title: "Add the EQ's own curve to the DB", disabled: !canAdd, run: () => library.addFromEq('eq') },
	]);
</script>

<aside class="eq-panel" aria-label="EQ">
	<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
	<GoalSection {library} {sources} {onopendb} />
	<SoftwareSection {studio} {setup} />
	<ResultSection {studio}>
		{#snippet actions()}
			<button bind:this={exportButton} class="main-button" disabled={!studio.solution} onclick={() => (showExport = !showExport)}>Export</button>
			<button bind:this={importButton} class="text-button" disabled={!setup.profile} title="Load a preset you already have, with every filter pinned" onclick={() => (showImport = !showImport)}>Import</button>
			<span class="spacer"></span>
			<Menu label="More ways to use the EQ" items={moreActions} />
		{/snippet}
	</ResultSection>
	<FilterList {studio} {setup} />
</aside>

<ExportPopover {studio} anchor={exportButton} bind:open={showExport} />
<ImportPopover {studio} anchor={importButton} bind:open={showImport} />

<style>
	.eq-panel {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--surface-1);
	}
	.eq-panel :global(section) {
		display: flex;
		flex-direction: column;
		padding: 12px 16px 14px;
		border-bottom: 1px solid var(--line-soft);
	}
	.eq-panel :global(section:last-child) {
		border-bottom: 0;
	}
	.eq-panel :global(h3) {
		margin: 0 0 10px;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.spacer {
		flex: 1;
	}
</style>
