<script lang="ts">
	import DfPicker from './DfPicker.svelte';
	import Planned from './Planned.svelte';
	import { curveText } from '../lib/curveExport';
	import { PSYCHOACOUSTIC, type Smoothing } from '../lib/curveMath';
	import { saveText } from '../lib/imageExport';
	import { SMOOTHING_CHOICES, type Library, type LibraryItem } from '../lib/library.svelte';
	import type { LoadedCurve } from '../lib/loading';
	import type { Sources } from '../lib/sources.svelte';
	import { adjustmentsFromLink, type Adjustments } from '../lib/targetAdjust';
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
	const dfGuess = $derived.by(() => {
		const guess = sources.guessDf(item);
		if (!guess || guess.looks !== 'raw') return guess;
		const df = compensations.find((compensation) => compensation.id === guess.id);
		return df ? { ...guess, name: df.name } : null;
	});

	const ADJUST_FIELDS: { field: keyof Adjustments; label: string; step: number; title: string }[] = [
		{ field: 'bass', label: 'Bass, dB', step: 1, title: 'A low shelf at 105 Hz' },
		{ field: 'tilt', label: 'Tilt, dB/oct', step: 0.1, title: 'Tilts the whole curve, in dB per octave' },
		{ field: 'treble', label: 'Treble, dB', step: 0.5, title: 'A high shelf at 2.5 kHz' },
		{ field: 'ear', label: 'Ear gain, dB', step: 0.5, title: 'A peak at 2.75 kHz' },
	];
	let linkError = $state('');

	function setAdjust(field: keyof Adjustments, text: string) {
		const value = Number(text);
		if (Number.isFinite(value)) library.change(item.id, { adjust: { ...item.adjust, [field]: value } });
	}

	function readLink(text: string) {
		linkError = '';
		if (!text.trim()) return;
		try {
			const adjustments = adjustmentsFromLink(text.trim());
			if (adjustments) library.change(item.id, { adjust: adjustments });
			else linkError = 'That link has no bass, tilt, treble or ear numbers.';
		} catch {
			linkError = "That isn't a link.";
		}
	}

	function smoothingLabel(smoothing: Smoothing): string {
		if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
		return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
	}

	function chooseSmoothing(text: string) {
		library.change(item.id, { smoothing: text === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(text) });
	}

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
			guess={dfGuess}
			onchoose={(id) => library.chooseDf(item.id, id)}
			onupload={(files) => sources.uploadDf(item.id, files)}
		/>
	{/if}

	<div class="row">
		<label class="field">
			<span>Smoothing</span>
			<select value={item.smoothing} onchange={(event) => chooseSmoothing(event.currentTarget.value)}>
				{#each SMOOTHING_CHOICES as smoothing (smoothing)}
					<option value={smoothing}>{smoothingLabel(smoothing)}</option>
				{/each}
			</select>
		</label>
		<label class="check">
			<input type="checkbox" checked={item.leveled} onchange={(event) => library.change(item.id, { leveled: event.currentTarget.checked })} />
			Line up at 0 dB
		</label>
	</div>
	<p class="hint">
		Smoothing only changes the drawing. The EQ always fits the full detail. Psychoacoustic works like REW's. It's 1/3 octave below 100 Hz, narrowing to 1/6 octave
		above 1 kHz, and peaks count for more than dips. Lining up shifts the curve so it averages 0 dB from 200 Hz to 2 kHz, like the others.
	</p>

	{#if item.kind !== 'bounds'}
		<fieldset class="adjust">
			<legend>Adjust, like squig.link's target tools</legend>
			<div class="adjust-row">
				{#each ADJUST_FIELDS as { field, label, step, title } (field)}
					<label class="field" {title}>
						<span>{label}</span>
						<input type="number" inputmode="decimal" {step} value={item.adjust[field]} onchange={(event) => setAdjust(field, event.currentTarget.value)} />
					</label>
				{/each}
			</div>
			<label class="field">
				<span>Or paste a squig.link share link</span>
				<input placeholder="https://...&bass=8&tilt=-0.4&treble=0&ear=0" onchange={(event) => readLink(event.currentTarget.value)} />
			</label>
			{#if linkError}<p class="error">{linkError}</p>{/if}
		</fieldset>
	{/if}

	{#if item.dfStatus && item.dfStatus.df === item.df}<p class="df-status {item.dfStatus.kind}">{item.dfStatus.text}</p>{/if}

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
			<Planned title="IEM or over-ear guesser" detail="Tells an IEM from an over-ear by the curve's shape." when="Milestone 6" />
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
	.df-status {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.df-status.verified {
		color: var(--series-1);
	}
	.df-status.unknown {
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
	.adjust {
		border: 1px solid var(--grid);
		border-radius: var(--radius);
		padding: 6px 10px 10px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
	}
	.adjust legend {
		font-size: 12px;
		color: var(--text-secondary);
		padding: 0 4px;
	}
	.adjust-row {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
	}
	.adjust-row span {
		font-size: 11.5px;
	}
	.adjust-row input {
		width: 100%;
		box-sizing: border-box;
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
