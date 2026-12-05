<script lang="ts">
	// The right column in EQ mode: what's EQ'd toward what, a compact list of the filters, and
	// how well they fit. Everything else is under "advanced".
	import CrossIcon from './CrossIcon.svelte';
	import FilterTable from './FilterTable.svelte';
	import FilterTypeIcon from './FilterTypeIcon.svelte';
	import FloatingPanel from './FloatingPanel.svelte';
	import Help from './Help.svelte';
	import PinButton from './PinButton.svelte';
	import ImportPanel from './ImportPanel.svelte';
	import ParametersPanel from './ParametersPanel.svelte';
	import StatsPanel from './StatsPanel.svelte';
	import { frequencyText, gainText, qText, TYPE_LABELS } from '../lib/filterKnobs';
	import { isLine, type Library } from '../lib/library.svelte';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../lib/request';
	import type { Setup } from '../lib/setup.svelte';
	import { isIdle, type Studio } from '../lib/studio.svelte';

	let { studio, setup, library }: { studio: Studio; setup: Setup; library: Library } = $props();

	const ADVANCED_PANEL_ID = 'eq-advanced';
	const PARAMETERS_PANEL_ID = 'eq-parameters';
	let showAdvanced = $state(false);
	let showParameters = $state(false);

	const lines = $derived(library.items.filter(isLine));
	const slots = $derived(setup.slots);
	const filters = $derived(studio.shown?.filters ?? []);
	/** Filters the solver left unused stay out of the list. */
	const rows = $derived(slots.map((_, slot) => slot).filter((slot) => filters[slot] && !studio.isSpare(slot, filters[slot])));
	const inUse = $derived(filters.filter((filter) => !isIdle(filter)).length);
	const report = $derived(studio.report);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	const volume = $derived(studio.inputs.volume);
	const volumeHint = $derived(setup.profile ? VOLUME_HINTS[volume][setup.profile.preamp ? 'preamp' : 'none'] : '');

	function stopEq() {
		studio.selectedSlot = null;
		library.setEq({ measurementId: null, targetId: null });
	}
</script>

<section class="card filters" aria-label="Filters">
	<div class="card-head">
		<h2>Filters</h2>
		{#if slots.length > 0}<span class="count">{inUse}/{slots.length}</span>{/if}
		<Help title="Filters">
			<p>The EQ's filters, fit so the curve marked EQ moves toward the target.</p>
			<p>Click a row or a numbered dot on the graph to turn its knobs. Scroll on a dot to change its Q.</p>
			<p>A pinned filter stays put and the others fit around it. Click the pin at the end of a row, or double-click a dot, to pin or unpin it. Dragging a dot pins it where you drop it.</p>
			<p>Advanced has the full table with pins and limits, the solver's parameters and more numbers about the fit.</p>
		</Help>
		<button class="icon-button push" onclick={() => setup.addFilter()} disabled={!setup.profile} aria-label="Add a filter" title="Add a peak by hand. It's pinned, so drag it where you want it.">
			<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9" /></svg>
		</button>
		<button class="icon-button close" onclick={stopEq} aria-label="Close the EQ" title="Close the EQ and go back to comparing"><CrossIcon /></button>
	</div>

	<div class="picks">
		<label>
			<span>EQ</span>
			<select value={library.eq.measurementId ?? ''} onchange={(event) => library.setEq({ measurementId: event.currentTarget.value || null })}>
				{#each lines as item (item.id)}
					<option value={item.id} disabled={item.id === library.eq.targetId}>c{item.tag} {item.name}</option>
				{/each}
			</select>
		</label>
		<label>
			<span>to</span>
			<select value={library.eq.targetId ?? ''} onchange={(event) => library.setEq({ targetId: event.currentTarget.value || null })}>
				<option value="">Pick a target</option>
				{#each library.items as item (item.id)}
					<option value={item.id} disabled={item.id === library.eq.measurementId}>c{item.tag} {item.name}</option>
				{/each}
			</select>
		</label>
	</div>

	{#if !setup.profile}
		<p class="note">Pick a device or app at the top, or start a custom one, and the filters show up here.</p>
	{:else if rows.length === 0}
		<p class="note">{slots.length === 0 ? 'No filters yet. Add one with +, or pick a device or app with its own set.' : 'No filters in use yet.'}</p>
	{:else}
		<div class="head" aria-hidden="true"><div class="grid"><span>#</span><span></span><span>FREQ</span><span>GAIN</span><span>Q</span></div><span class="pin-space"></span></div>
		<ul class="rows">
			{#each rows as slot (slot)}
				{@const filter = filters[slot]}
				<li class:selected={studio.selectedSlot === slot}>
					<button
						class="grid row"
						class:selected={studio.selectedSlot === slot}
						class:idle={isIdle(filter)}
						onclick={() => (studio.selectedSlot = studio.selectedSlot === slot ? null : slot)}
						aria-pressed={studio.selectedSlot === slot}
						aria-label="Filter {slot + 1}, {TYPE_LABELS[filter.type]}, {frequencyText(filter.frequency)} Hz, {gainText(filter.gain)} dB, Q {qText(filter.q)}"
					>
						<span class="number"><span class="bar" class:pinned={studio.isLocked(slot)}></span>{slot + 1}</span>
						<span class="type"><FilterTypeIcon type={filter.type} /></span>
						<span>{frequencyText(filter.frequency)}</span>
						<span class="gain">{gainText(filter.gain)}</span>
						<span class="q">{qText(filter.q)}</span>
					</button>
					<PinButton {studio} filterSlot={slot} />
				</li>
			{/each}
		</ul>
	{/if}

	<div class="foot">
		{#if report}
			<span>error <span class="value">{report.before_stats.error_sd_db.toFixed(2)} -> {report.after_stats.error_sd_db.toFixed(2)} dB</span></span>
			<span>{report.is_bounds ? 'outside bounds' : 'outside target'} <span class="value">{report.before_stats.outside_percent.toFixed(0)}% -> {report.after_stats.outside_percent.toFixed(1)}%</span></span>
		{/if}
		<button class="advanced" popovertarget={ADVANCED_PANEL_ID} aria-expanded={showAdvanced}>advanced ...</button>
	</div>

	<FloatingPanel id={ADVANCED_PANEL_ID} title="Advanced EQ" width={620} bind:open={showAdvanced}>
		<div class="advanced-body">
			<div class="settings">
				<label class="field">
					<span>Volume</span>
					<select value={volume} title={volumeHint} onchange={(event) => studio.update({ volume: event.currentTarget.value as AppVolume })}>
						{#each Object.entries(VOLUME_LABELS) as [mode, label] (mode)}
							<option value={mode}>{label}</option>
						{/each}
					</select>
				</label>
				<div class="buttons">
					<button popovertarget={PARAMETERS_PANEL_ID} aria-expanded={showParameters}>Parameters</button>
					<button onclick={() => library.addFromEq('after')} disabled={!canAdd} title="Add the measurement after this EQ to the curve list">Add result</button>
					<button onclick={() => library.addFromEq('eq')} disabled={!canAdd} title="Add the EQ's own curve to the curve list">Add EQ</button>
				</div>
				<FloatingPanel id={PARAMETERS_PANEL_ID} title="Parameters" width={560} bind:open={showParameters}>
					<ParametersPanel {studio} {setup} />
				</FloatingPanel>
			</div>
			{#if setup.profile}<FilterTable {studio} {setup} />{/if}
			<section>
				<h4>Numbers</h4>
				<StatsPanel {studio} />
			</section>
			<section>
				<h4>Import a preset</h4>
				<ImportPanel {studio} />
			</section>
		</div>
	</FloatingPanel>
</section>

<style>
	.filters {
		display: flex;
		flex-direction: column;
		padding-bottom: var(--card-padding);
	}
	.close :global(svg) {
		width: 15px;
		height: 15px;
	}
	.picks {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 0 var(--card-padding) var(--card-padding);
		margin-bottom: 6px;
		border-bottom: 1px solid var(--grid);
	}
	.picks label {
		display: grid;
		grid-template-columns: 2em minmax(0, 1fr);
		align-items: center;
		color: var(--faint);
	}
	.picks select {
		min-width: 0;
	}
	.grid {
		display: grid;
		grid-template-columns: 28px 18px minmax(0, 1fr) 50px 42px;
		gap: 4px;
		align-items: center;
		text-align: right;
	}
	.head {
		display: flex;
		padding: 0 4px 2px;
		font-size: 10px;
		letter-spacing: 0.08em;
		color: var(--faint);
	}
	.head .grid {
		flex: 1;
		padding: 0 4px;
	}
	.head span:first-child {
		text-align: left;
	}
	/* Room for the pin buttons, so the numbers line up over their columns. */
	.pin-space {
		flex: none;
		width: 24px;
	}
	li {
		display: flex;
		align-items: center;
		border-radius: var(--radius);
	}
	li:hover {
		background: var(--hover);
	}
	li.selected {
		background: var(--selected);
	}
	.rows {
		list-style: none;
		margin: 0;
		padding: 0 4px;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.row {
		flex: 1;
		min-width: 0;
		height: 26px;
		padding: 0 4px;
		border: none;
		border-radius: var(--radius);
		background: none;
		font-size: var(--text-detail);
	}
	.row.idle {
		color: var(--faint);
	}
	.number {
		display: flex;
		align-items: center;
		gap: 5px;
		text-align: left;
	}
	.bar {
		width: 2px;
		height: 11px;
		border-radius: 1px;
		background: var(--border);
	}
	.row.selected .bar {
		background: var(--accent);
	}
	.bar.pinned {
		background: var(--locked);
	}
	.type {
		display: grid;
		color: var(--muted);
	}
	.q {
		color: var(--muted);
	}
	.note {
		margin: 0;
		padding: 0 var(--card-padding);
		color: var(--faint);
		font-size: var(--text-small);
	}
	.foot {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 8px var(--card-padding) 0;
		padding: 8px 0 0;
		border-top: 1px solid var(--grid);
		font-size: var(--text-small);
		color: var(--muted);
	}
	.foot .value {
		color: var(--text);
	}
	.advanced {
		align-self: flex-start;
		margin-top: 2px;
		padding: 0;
		border: none;
		background: none;
		color: var(--accent);
		font-size: var(--text-small);
	}
	.advanced-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.settings {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: 8px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--text-small);
	}
	.buttons {
		display: flex;
		gap: 4px;
		margin-left: auto;
	}
	h4 {
		margin: 0 0 4px;
		font-size: var(--text-detail);
		color: var(--muted);
	}
</style>
