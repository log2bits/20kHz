<script lang="ts">
	import DfPicker from './DfPicker.svelte';
	import Help from './Help.svelte';
	import KnobInput from './KnobInput.svelte';
	import Planned from './Planned.svelte';
	import { PSYCHOACOUSTIC, type Smoothing } from '../lib/curveMath';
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

	/** Each knob turns over `range` in steps of `step`. Typing can go past the range. */
	const ADJUST_FIELDS: { field: keyof Adjustments; label: string; step: number; range: [number, number] }[] = [
		{ field: 'bass', label: 'Bass, dB', step: 0.5, range: [-12, 12] },
		{ field: 'tilt', label: 'Tilt, dB/oct', step: 0.1, range: [-2, 2] },
		{ field: 'treble', label: 'Treble, dB', step: 0.5, range: [-12, 12] },
		{ field: 'ear', label: 'Ear gain, dB', step: 0.5, range: [-12, 12] },
	];
	const smoothingId = $props.id();
	const expressionId = `${smoothingId}-expression`;
	let linkError = $state('');

	function setAdjust(field: keyof Adjustments, value: number) {
		if (Number.isFinite(value)) library.change(item.id, { adjust: { ...item.adjust, [field]: value } });
	}

	/** Enough decimals to show the step, so 0.1 steps show 0.3 and whole steps show 3. */
	function stepDecimals(step: number): number {
		return Math.max(0, -Math.floor(Math.log10(step)));
	}

	function turnAdjust(field: keyof Adjustments, value: number, step: number) {
		setAdjust(field, Number((Math.round(value / step) * step).toFixed(stepDecimals(step))));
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
</script>

<div class="settings">
	<label class="field">
		<span>Name</span>
		<input value={item.name} onchange={(event) => library.change(item.id, { name: event.currentTarget.value.trim() || item.name })} />
	</label>

	{#if item.link || parsed.length}
		<div class="source">
			{#if item.link}
				<a href={item.link.url} target="_blank" rel="noopener noreferrer">
					{item.link.label}
					<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3H3v10h10v-3M9 3h4v4M13 3 7 9" /></svg>
				</a>
			{/if}
			{#each parsed as [label, loaded] (label)}
				<span class="parsed">{label}{loaded.note}</span>
				{#each loaded.warnings as warning, i (i)}<span class="warning">{warning}</span>{/each}
			{/each}
		</div>
	{/if}

	{#if item.kind === 'expression'}
		<div class="field">
			<div class="label-row">
				<label for={expressionId}>Expression</label>
				<Help title="Expressions">
					<p>Curves go by their tag, like c3. <code>avg(c1..c4)</code> averages a range, and <code>c3 + c1 - c2</code> adds the difference of c1 and c2 to c3.</p>
					<p><code>min</code>, <code>max</code> and <code>sum</code> work like avg, and numbers add or scale.</p>
					<p>It uses each curve as drawn, with its DF off, smoothed and lined up.</p>
				</Help>
			</div>
			<input
				id={expressionId}
				class="expression"
				value={item.expression}
				spellcheck="false"
				autocomplete="off"
				onchange={(event) => library.change(item.id, { expression: event.currentTarget.value })}
			/>
		</div>
		{#if drawn?.error}<p class="error">{drawn.error}</p>{/if}
	{:else}
		<DfPicker
			{compensations}
			value={item.df}
			customDf={item.customDf}
			status={item.dfStatus && item.dfStatus.df === item.df ? item.dfStatus : null}
			guess={dfGuess}
			onchoose={(id) => library.chooseDf(item.id, id)}
			onupload={(files) => sources.uploadDf(item.id, files)}
		/>
	{/if}

	<div class="row">
		<div class="field">
			<div class="label-row">
				<label for={smoothingId}>Smoothing</label>
				<Help title="Smoothing and lining up">
					<p>Smoothing only changes the drawing. The EQ always fits the full detail.</p>
					<p>Psychoacoustic works like REW's. It's 1/3 octave below 100 Hz, narrowing to 1/6 octave above 1 kHz, and peaks count for more than dips.</p>
					<p>Lining up shifts the curve so it averages 0 dB from 200 Hz to 2 kHz, like the others.</p>
				</Help>
			</div>
			<select id={smoothingId} value={item.smoothing} onchange={(event) => chooseSmoothing(event.currentTarget.value)}>
				{#each SMOOTHING_CHOICES as smoothing (smoothing)}
					<option value={smoothing}>{smoothingLabel(smoothing)}</option>
				{/each}
			</select>
		</div>
		<label class="check">
			<input type="checkbox" checked={item.leveled} onchange={(event) => library.change(item.id, { leveled: event.currentTarget.checked })} />
			Line up at 0 dB
		</label>
	</div>

	{#if item.kind !== 'bounds'}
		<fieldset class="adjust">
			<legend>
				Adjust
				<Help title="Adjustments">
					<p>These go on top of the curve, the same way squig.link's target tools work.</p>
					<p>Bass is a low shelf at 105 Hz. Tilt tilts the whole curve, in dB per octave. Treble is a high shelf at 2.5 kHz. Ear gain is a peak at 2.75 kHz.</p>
					<p>Drag a knob up or down, with Shift for fine steps, or type a number. Double-click a knob to set it back to 0.</p>
					<p>Paste a squig.link share link to copy its numbers.</p>
				</Help>
			</legend>
			<div class="adjust-row">
				{#each ADJUST_FIELDS as { field, label, step, range } (field)}
					<div class="field">
						<span>{label}</span>
						<KnobInput
							label="Turn {label}"
							value={item.adjust[field]}
							{range}
							bipolar
							resetTo={0}
							onturn={(value) => turnAdjust(field, value, step)}
							text={item.adjust[field].toFixed(stepDecimals(step))}
							inputLabel={label}
							onedit={(text) => setAdjust(field, Number(text))}
						/>
					</div>
				{/each}
			</div>
			<input aria-label="squig.link share link" placeholder="Paste a squig.link share link" onchange={(event) => readLink(event.currentTarget.value)} />
			{#if linkError}<p class="error">{linkError}</p>{/if}
		</fieldset>
	{/if}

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
		gap: 12px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.label-row {
		display: flex;
		align-items: center;
		gap: 6px;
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
	.source {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--text-detail);
		color: var(--muted);
		overflow-wrap: anywhere;
	}
	.source a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		width: fit-content;
		font-size: var(--text-body);
		color: var(--after);
	}
	.source svg {
		width: 12px;
		height: 12px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.warning {
		color: var(--series-2);
	}
	.error {
		margin: 0;
		font-size: var(--text-detail);
		color: var(--danger);
	}
	.expression {
		font-family: var(--font-mono);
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
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: var(--text-detail);
		color: var(--text-secondary);
		padding: 0 4px;
	}
	.adjust-row {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
	}
	.adjust-row span {
		font-size: var(--text-small);
	}
	.adjust-row :global(input) {
		width: 3em;
	}
	.adjust > input {
		font-size: var(--text-detail);
	}
	.more summary {
		cursor: pointer;
		font-size: var(--text-detail);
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
