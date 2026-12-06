<script lang="ts">
	// The curves and the EQ, sharing one panel beside the graph with a switch between them. The
	// header holds the picked tab's actions.
	import Panel, { type PanelTab } from '../ui/Panel.svelte';
	import IconButton from '../ui/IconButton.svelte';
	import CurvesView from './curves/CurvesView.svelte';
	import EqView from './eq/EqView.svelte';
	import ExportPanel from './eq/ExportPanel.svelte';
	import { focusSearch } from './top/searchBox';
	import type { Library } from '../lib/library.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Sources } from '../lib/sources.svelte';
	import type { Studio } from '../lib/studio.svelte';

	type Tab = 'curves' | 'eq';
	/** The open tab. The graph shows only the EQ's lines while it's on EQ. */
	let { studio, setup, library, sources, tab = $bindable('curves') }: { studio: Studio; setup: Setup; library: Library; sources: Sources; tab?: Tab } = $props();

	let showExport = $state(false);
	let exportButton = $state<HTMLButtonElement | null>(null);

	const eqMode = $derived(library.eq.measurementId !== null);
	const tabs = $derived<PanelTab[]>([
		{ value: 'curves', label: 'Curves' },
		{ value: 'eq', label: 'EQ' },
	]);

	/** Starting an EQ, from either tab or an example, shows it. */
	$effect(() => {
		if (eqMode) tab = 'eq';
	});

	function stopEq() {
		studio.selectedSlot = null;
		showExport = false;
		library.setEq({ measurementId: null, targetId: null });
	}
</script>

<Panel title="Curves and EQ" {tabs} bind:tab={() => tab, (next) => (tab = next as Tab)}>
	{#snippet actions()}
		{#if tab === 'curves'}
			<IconButton icon="plus" label="Add a curve" title="Add a curve from the search box" onclick={focusSearch} />
		{:else if eqMode}
			<IconButton
				bind:element={exportButton}
				icon="export"
				label="Export the EQ"
				title="Export the EQ for your software"
				pressed={showExport}
				disabled={!studio.solution}
				onclick={() => (showExport = !showExport)}
			/>
			<span class="icon-divider" aria-hidden="true"></span>
			<IconButton icon="cross" label="Close the EQ" title="Close the EQ and go back to comparing" onclick={stopEq} />
		{/if}
	{/snippet}
	{#if tab === 'curves'}
		<CurvesView {library} {sources} compensations={setup.compensations} />
	{:else}
		<EqView {studio} {setup} {library} {sources} />
	{/if}
</Panel>

<ExportPanel {studio} anchor={exportButton} bind:open={showExport} />
