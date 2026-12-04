<script lang="ts">
	import DfPicker from './DfPicker.svelte';
	import Planned from './Planned.svelte';
	import { SMOOTHING_CHOICES, type CurveRole, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { NamedCurve } from '../lib/types';

	let { library, item, compensations }: { library: Library; item: LibraryItem; compensations: NamedCurve[] } = $props();

	const parsed = $derived<[string, LoadedCurve][]>(
		item.kind === 'curve'
			? [['', item.source]]
			: [
					['Upper: ', item.upper],
					['Lower: ', item.lower],
				],
	);
</script>

<div class="settings">
	<label class="field">
		<span>Name</span>
		<input value={item.name} onchange={(event) => library.change(item.id, { name: event.currentTarget.value.trim() || item.name })} />
	</label>

	{#if item.kind === 'curve'}
		<label class="field">
			<span>Drawn as</span>
			<select value={item.role} onchange={(event) => library.change(item.id, { role: event.currentTarget.value as CurveRole })}>
				<option value="response">A response (solid line)</option>
				<option value="target">A target (dashed line)</option>
			</select>
		</label>
	{/if}

	<DfPicker
		{compensations}
		value={item.df}
		customDf={item.customDf}
		onchoose={(id) => library.chooseDf(item.id, id)}
		onupload={(files) => library.uploadDf(item.id, files)}
	/>

	<div class="row">
		<label class="field">
			<span>Smoothing</span>
			<select value={item.smoothing} onchange={(event) => library.change(item.id, { smoothing: Number(event.currentTarget.value) })}>
				{#each SMOOTHING_CHOICES as fraction (fraction)}
					<option value={fraction}>{fraction === 0 ? 'None' : `1/${fraction} octave`}</option>
				{/each}
			</select>
		</label>
		<label class="check">
			<input type="checkbox" checked={item.leveled} onchange={(event) => library.change(item.id, { leveled: event.currentTarget.checked })} />
			Line up at 0 dB
		</label>
	</div>
	<p class="hint">Smoothing only changes the drawing. The EQ always fits the full detail. Lining up shifts the curve so it averages 0 dB from 200 Hz to 2 kHz, like the others.</p>

	<div class="parsed">
		{#each parsed as [label, loaded] (label)}
			<div>{label}<strong>{loaded.curve.meta.name}</strong>: {loaded.note}</div>
			{#each loaded.warnings as warning, i (i)}<div class="warning">{warning}</div>{/each}
		{/each}
	</div>

	<details class="more">
		<summary>Planned tools</summary>
		<div class="planned-list">
			<Planned title="Rig guesser" detail="Guesses the rig, raw or compensated, and IEM or over-ear from the curve." when="Milestone 6" />
			<Planned title="Curve math" detail="Average, subtract, normalize, tilt and align curves into a new one." when="Planned" />
			<Planned title="Fix what the parser found" detail="Pick the frequency and level columns and the units by hand." when="Planned" />
			<Planned title="Rig, source and measurer" detail="Credit shown on every graph, with IEM or over-ear and pads or tips." when="Planned" />
			<Planned title="Trace a graph image" detail="Click two points per axis, then along the curve." when="Milestone 6" />
		</div>
	</details>
</div>

<style>
	.settings {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 10px 0 4px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.row {
		display: flex;
		gap: 14px;
		align-items: flex-end;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		padding-bottom: 6px;
	}
	select,
	input:not([type='checkbox']) {
		max-width: 100%;
	}
	.hint,
	.parsed {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.parsed {
		color: var(--text-secondary);
	}
	.warning {
		color: var(--series-2);
	}
	.more summary {
		cursor: pointer;
		font-size: 12.5px;
		color: var(--text-secondary);
		width: fit-content;
	}
	.planned-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 6px;
	}
</style>
