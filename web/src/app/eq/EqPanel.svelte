<script lang="ts">
	// The EQ workspace's left side, top to bottom in the order you'd set an EQ up: what to EQ
	// toward what, the software it's for, how well it fits, and taking it home.
	import ExportPopover from './ExportPopover.svelte';
	import GoalSection from './GoalSection.svelte';
	import ImportPopover from './ImportPopover.svelte';
	import ResultSection from './ResultSection.svelte';
	import SoftwareSection from './SoftwareSection.svelte';
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let { studio, setup, library, sources, workspaces }: { studio: Studio; setup: Setup; library: Library; sources: Sources; workspaces: Workspaces } = $props();

	let showExport = $state(false);
	let showImport = $state(false);
	let exportButton = $state<HTMLButtonElement | null>(null);
	let importButton = $state<HTMLButtonElement | null>(null);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
</script>

<aside class="eq-panel" aria-label="EQ">
	<div class="mode"><ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} /></div>
	<GoalSection {library} {sources} />
	<SoftwareSection {studio} {setup} />
	<ResultSection {studio} />
	<section class="use">
		<h3>Use it</h3>
		<div class="buttons">
			<button bind:this={exportButton} class="main-button" disabled={!studio.solution} onclick={() => (showExport = !showExport)}>Export</button>
			<button bind:this={importButton} class="text-button" disabled={!setup.profile} title="Load a preset you already have, with every filter pinned" onclick={() => (showImport = !showImport)}>Import</button>
		</div>
		<div class="buttons">
			<button class="text-button" disabled={!canAdd} title="Add the curve with this EQ on to the curves in Compare" onclick={() => library.addFromEq('after')}>Add result as a curve</button>
			<button class="text-button" disabled={!canAdd} title="Add the EQ's own curve to the curves in Compare" onclick={() => library.addFromEq('eq')}>Add EQ curve</button>
		</div>
	</section>
</aside>

<ExportPopover {studio} anchor={exportButton} bind:open={showExport} />
<ImportPopover {studio} anchor={importButton} bind:open={showImport} />

<style>
	.eq-panel {
		/* The library dock's width, so the mode switch stays put between workspaces. */
		width: 330px;
		flex: none;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--surface-1);
		border-right: 1px solid var(--line-soft);
		--field-label-width: 52px;
	}
	.eq-panel :global(section) {
		display: flex;
		flex-direction: column;
		padding: 12px 16px 14px;
		border-bottom: 1px solid var(--line-soft);
	}
	.eq-panel :global(h3) {
		margin: 0 0 6px;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.mode {
		flex: none;
		padding: 14px 14px 2px;
	}
	.use {
		border-bottom: 0;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-left: -8px;
	}
	.buttons + .buttons {
		margin-top: 4px;
	}
	.main-button {
		margin-left: 8px;
	}
</style>
