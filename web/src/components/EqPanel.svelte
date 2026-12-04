<script lang="ts">
	import DeviceBar from './DeviceBar.svelte';
	import DeviceEditor from './DeviceEditor.svelte';
	import FitOptions from './FitOptions.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import FilterTable from './FilterTable.svelte';
	import type { BoundsMode, Library } from '../lib/library.svelte';
	import type { Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';

	/** The EQ under the graph: which curve to move toward which, the device, and its filters. */
	let { studio, setup, library }: { studio: Studio; setup: Setup; library: Library } = $props();

	const DEVICE_PANEL_ID = 'device-settings';
	const FIT_PANEL_ID = 'fit-options';
	let showDevice = $state(false);
	let showFit = $state(false);

	const curves = $derived(library.items.filter((item) => item.kind === 'curve'));
	const target = $derived(library.target);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && target !== undefined);
</script>

<section class="eq-panel" aria-label="EQ">
	<header>
		<div class="picks">
			<h2>EQ</h2>
			<label class="field">
				<span>Measurement</span>
				<select value={library.eq.measurementId ?? ''} onchange={(event) => library.setEq({ measurementId: event.currentTarget.value || null })}>
					<option value="">None</option>
					{#each curves as item (item.id)}
						<option value={item.id} disabled={item.id === library.eq.targetId}>{item.name}</option>
					{/each}
				</select>
			</label>
			<label class="field">
				<span>Target</span>
				<select value={library.eq.targetId ?? ''} onchange={(event) => library.setEq({ targetId: event.currentTarget.value || null })}>
					<option value="">None</option>
					{#each library.items as item (item.id)}
						<option value={item.id} disabled={item.id === library.eq.measurementId}>{item.name}</option>
					{/each}
				</select>
			</label>
			{#if target?.kind === 'bounds'}
				<label class="field">
					<span>Inside the bounds</span>
					<select value={library.eq.boundsMode} onchange={(event) => library.setEq({ boundsMode: event.currentTarget.value as BoundsMode })}>
						<option value="bounds_center">Pull toward the middle</option>
						<option value="keep_shape">Keep the headphone's shape</option>
					</select>
				</label>
			{/if}
			<div class="buttons">
				<button class:on={showFit} popovertarget={FIT_PANEL_ID} aria-expanded={showFit}>Fit options</button>
				<button onclick={() => library.addFromEq('after')} disabled={!canAdd} title="Add the measurement after this EQ to the curve list">Add result</button>
				<button onclick={() => library.addFromEq('eq')} disabled={!canAdd} title="Add the EQ's own curve to the curve list">Add EQ</button>
				<button class:on={showDevice} popovertarget={DEVICE_PANEL_ID} aria-expanded={showDevice}>Device settings</button>
			</div>
			<FloatingPanel id={FIT_PANEL_ID} title="Fit options" width={460} bind:open={showFit}>
				<FitOptions {studio} />
			</FloatingPanel>
			<FloatingPanel id={DEVICE_PANEL_ID} title="Device settings" width={680} bind:open={showDevice}>
				<DeviceEditor {setup} />
			</FloatingPanel>
		</div>
		<DeviceBar {studio} {setup} />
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
	.eq-panel {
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
		flex-direction: column;
		gap: 8px;
		padding: 10px 14px;
		border-bottom: 1px solid var(--grid);
	}
	.picks {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px 14px;
	}
	h2 {
		font-size: 14px;
		padding-bottom: 6px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
		font-size: 11.5px;
		color: var(--text-secondary);
	}
	select {
		height: 30px;
		box-sizing: border-box;
		width: 16em;
		max-width: 100%;
		font-size: 13px;
	}
	/* The buttons sit at the far right of the row when there's room. */
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-left: auto;
	}
	.buttons button {
		font-size: 12.5px;
	}
	.buttons button.on {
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
		.buttons {
			margin-left: 0;
		}
	}
</style>
