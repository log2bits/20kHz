<script lang="ts">
	import DfPicker from './DfPicker.svelte';
	import Planned from './Planned.svelte';
	import { curveText } from '../lib/curveExport';
	import { saveText } from '../lib/imageExport';
	import { SMOOTHING_CHOICES, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { Sources } from '../lib/sources.svelte';
	import type { NamedCurve } from '../lib/types';

	let { library, sources, item, compensations }: { library: Library; sources: Sources; item: LibraryItem; compensations: NamedCurve[] } = $props();

	const parsed = $derived<[string, LoadedCurve][]>(
		item.kind === 'curve'
			? [['', item.source]]
			: item.kind === 'bounds'
				? [
						['Upper: ', item.upper],
						['Lower: ', item.lower],
					]
				: [],
	);
	const drawn = $derived(library.drawn.get(item.id));

	function exportText() {
		if (drawn) saveText(curveText(item.name, drawn), item.name);
	}
</script>

<div class="settings">
	<label class="field">
		<span>Name</span>
		<input value={item.name} onchange={(event) => library.change(item.id, { name: event.currentTarget.value.trim() || item.name })} />
	</label>

	{#if item.kind === 'expression'}
		<label class="field">
			<span>Expression</span>
			<input
				class="expression"
				value={item.expression}
				spellcheck="false"
				autocomplete="off"
				onchange={(event) => library.change(item.id, { expression: event.currentTarget.value })}
			/>
		</label>
		{#if drawn?.error}<p class="error">{drawn.error}</p>{/if}
		<p class="hint">
			Curves go by their tag, like c3. <code>avg(c1..c4)</code> averages a range, and <code>c3 + c1 - c2</code> adds the difference of c1 and c2 to c3.
			min, max and sum work like avg, and numbers add or scale. It uses each curve as drawn, with its DF off, smoothed and lined up.
		</p>
	{:else}
		<DfPicker
			{compensations}
			value={item.df}
			customDf={item.customDf}
			onchoose={(id) => library.chooseDf(item.id, id)}
			onupload={(files) => sources.uploadDf(item.id, files)}
		/>
	{/if}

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

	{#if item.warning}<p class="warning">{item.warning}</p>{/if}

	<button class="export" onclick={exportText} disabled={!drawn || !!drawn.error} title="The curve as drawn, as a frequency and dB table">Save as text</button>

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
		margin: 0;
		font-size: 12px;
		color: var(--series-2);
	}
	.error {
		margin: 0;
		font-size: 12px;
		color: var(--danger);
	}
	.expression {
		font-family: var(--font-mono);
	}
	code {
		font-family: var(--font-mono);
		color: var(--text-secondary);
	}
	.export {
		align-self: flex-start;
		font-size: 12px;
		padding: 3px 10px;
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
