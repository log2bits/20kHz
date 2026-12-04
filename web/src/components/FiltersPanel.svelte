<script lang="ts">
	import DeviceBar from './DeviceBar.svelte';
	import DeviceEditor from './DeviceEditor.svelte';
	import FilterTable from './FilterTable.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	/** The EQ's filters under the graph, with the device they're for. */
	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	let showDevice = $state(false);
</script>

<section class="filters-panel" aria-label="EQ filters">
	<header>
		<h2>EQ filters</h2>
		<DeviceBar {setup} />
		<button class="more" onclick={() => (showDevice = !showDevice)} aria-expanded={showDevice}>
			{showDevice ? 'Hide device settings' : 'Device settings'}
		</button>
	</header>
	<div class="table-scroll">
		{#if showDevice}
			<div class="device-settings"><DeviceEditor {setup} /></div>
		{/if}
		{#if setup.profile}
			<FilterTable {studio} {setup} />
		{:else}
			<p class="muted">Pick a device or app, or start a custom one, and the filters show up here.</p>
		{/if}
	</div>
</section>

<style>
	.filters-panel {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		background: var(--panel);
		border: 1px solid var(--grid);
		border-radius: var(--radius);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px 20px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--grid);
	}
	h2 {
		font-size: 14px;
		padding-bottom: 6px;
	}
	.more {
		margin-left: auto;
		margin-bottom: 2px;
		font-size: 12.5px;
	}
	.device-settings {
		padding: 10px 0 12px;
		border-bottom: 1px solid var(--grid);
		margin-bottom: 4px;
	}
	/* Scrolls on its own when there are more filters than room, so the graph keeps its share. */
	.table-scroll {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		padding: 4px 14px 10px;
		scrollbar-width: thin;
	}
	.muted {
		margin: 6px 0;
	}
</style>
