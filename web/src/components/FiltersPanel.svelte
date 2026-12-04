<script lang="ts">
	import DeviceBar from './DeviceBar.svelte';
	import DeviceEditor from './DeviceEditor.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import FilterTable from './FilterTable.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	/** The EQ's filters under the graph, with the device they're for. */
	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const DEVICE_PANEL_ID = 'device-settings';
	let showDevice = $state(false);
</script>

<section class="filters-panel" aria-label="EQ filters">
	<header>
		<h2>EQ filters</h2>
		<DeviceBar {studio} {setup} />
		<button class="more" class:on={showDevice} popovertarget={DEVICE_PANEL_ID} aria-expanded={showDevice}>Device settings</button>
		<FloatingPanel id={DEVICE_PANEL_ID} title="Device settings" width={680} bind:open={showDevice}>
			<DeviceEditor {setup} />
		</FloatingPanel>
	</header>
	<div class="table-scroll">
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
	/* The device row wraps inside itself, so the settings button stays at the top right. */
	header {
		display: flex;
		align-items: flex-start;
		gap: 8px 20px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--grid);
	}
	h2 {
		font-size: 14px;
		padding-bottom: 6px;
	}
	header > :global(.device-bar) {
		flex: 1 1 auto;
	}
	h2 {
		flex: none;
		align-self: flex-start;
		margin-top: 20px;
	}
	.more {
		flex: none;
		margin-top: 16px;
		font-size: 12.5px;
	}
	.more.on {
		border-color: var(--after);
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
	@media (max-width: 800px) {
		header {
			flex-wrap: wrap;
		}
		h2,
		.more {
			margin-top: 0;
		}
	}
</style>
