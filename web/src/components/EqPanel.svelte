<script lang="ts">
	import FloatingPanel from './FloatingPanel.svelte';
	import Help from './Help.svelte';
	import FilterTable from './FilterTable.svelte';
	import ParametersPanel from './ParametersPanel.svelte';
	import StatsPanel from './StatsPanel.svelte';
	import { isLine, type Library } from '../lib/library.svelte';
	import { slotsOf } from '../lib/profileEdit';
	import { VOLUME_HINTS, VOLUME_LABELS, type AppVolume } from '../lib/request';
	import { CUSTOM_PROFILE, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { DeviceProfile } from '../lib/types';

	/** The EQ under the graph: which curve to move toward which, the preset it fills in, and its filters. */
	let { studio, setup, library }: { studio: Studio; setup: Setup; library: Library } = $props();

	const PARAMETERS_PANEL_ID = 'eq-parameters';
	const STATS_PANEL_ID = 'eq-stats';
	let showParameters = $state(false);
	let showStats = $state(false);

	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const PRESET_GROUPS = [
		{ label: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ label: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	const curves = $derived(library.items.filter(isLine));
	const target = $derived(library.target);
	const canAdd = $derived(studio.curves !== null && library.measurement !== undefined && target !== undefined);
	const profile = $derived(setup.profile);
	const volume = $derived(studio.inputs.volume);
	const volumeHint = $derived(profile ? VOLUME_HINTS[volume][profile.preamp ? 'preamp' : 'none'] : '');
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
			{#if target}
				<div class="field">
					<div class="label-row">
						<label for="eq-fit">{isLine(target) ? 'Fit the target' : 'Fit the bounds'}</label>
						<Help title="Fitting within measurement error">
							<p>Measurements of the same headphone disagree by unit, seal and rig, mostly in the treble and in a few typical shapes.</p>
							<p>Within measurement error, the EQ doesn't chase misses that look like that. Exactly fits every bump.</p>
						</Help>
					</div>
					<select id="eq-fit" class="fit" value={library.eq.withinError ? 'within' : 'exact'} onchange={(event) => library.setEq({ withinError: event.currentTarget.value === 'within' })}>
						<option value="exact">Exactly</option>
						<option value="within">Within measurement error</option>
					</select>
				</div>
			{/if}
			<label class="field">
				<span>Preset</span>
				<select value={setup.profileName} onchange={(event) => setup.chooseProfile(event.currentTarget.value)} title="Fills in the parameters for a device or app. All of them stay editable.">
					<option value="" disabled>Pick a device or app</option>
					{#each PRESET_GROUPS as group (group.label)}
						<optgroup label={group.label}>
							{#each setup.allProfiles.filter(group.matches) as option (option.name)}
								<option value={option.name}>{option.name}</option>
							{/each}
						</optgroup>
					{/each}
					<option value={CUSTOM_PROFILE}>{profile && setup.profileName === CUSTOM_PROFILE ? 'Custom' : 'Custom, start blank'}</option>
				</select>
			</label>
			<label class="field">
				<span>Volume</span>
				<select class="volume" value={volume} title={volumeHint} onchange={(event) => studio.update({ volume: event.currentTarget.value as AppVolume })}>
					{#each Object.entries(VOLUME_LABELS) as [mode, label] (mode)}
						<option value={mode}>{label}</option>
					{/each}
				</select>
			</label>
			<div class="buttons">
				<button class:on={showParameters} popovertarget={PARAMETERS_PANEL_ID} aria-expanded={showParameters}>Parameters</button>
				<button class:on={showStats} popovertarget={STATS_PANEL_ID} aria-expanded={showStats}>Stats</button>
				<button onclick={() => library.addFromEq('after')} disabled={!canAdd} title="Add the measurement after this EQ to the curve list">Add result</button>
				<button onclick={() => library.addFromEq('eq')} disabled={!canAdd} title="Add the EQ's own curve to the curve list">Add EQ</button>
			</div>
			<FloatingPanel id={PARAMETERS_PANEL_ID} title="Parameters" width={560} bind:open={showParameters}>
				<ParametersPanel {studio} {setup} />
			</FloatingPanel>
			<FloatingPanel id={STATS_PANEL_ID} title="Stats" width={380} bind:open={showStats}>
				<StatsPanel {studio} />
			</FloatingPanel>
		</div>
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
	.label-row {
		display: flex;
		align-items: center;
		gap: 6px;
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
		width: 13em;
		max-width: 100%;
		font-size: 13px;
	}
	.volume,
	.fit {
		width: auto;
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
