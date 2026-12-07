<script lang="ts">
	// One curve's settings: what it's for, where it came from, how it's drawn, and adjustments
	// on top of it. Sounds like opens beside it rather than inside.
	import Panel from '../../ui/Panel.svelte';
	import Section from '../../ui/Section.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import SelectField from '../../ui/SelectField.svelte';
	import TextField from '../../ui/TextField.svelte';
	import Toggle from '../../ui/Toggle.svelte';
	import KnobField from '../../ui/KnobField.svelte';
	import Icon from '../../ui/Icon.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import DfField from './DfField.svelte';
	import SimilarPanel from './SimilarPanel.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { PSYCHOACOUSTIC, type Smoothing } from '../../lib/curveMath';
	import { curveText } from '../../lib/curveExport';
	import { saveText } from '../../lib/imageExport';
	import { isLine, SMOOTHING_CHOICES, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { LoadedCurve } from '../../lib/loading';
	import type { Sources } from '../../lib/sources.svelte';
	import { adjustmentsFromLink, type Adjustments } from '../../lib/targetAdjust';
	import type { NamedCurve } from '../../lib/types';

	let {
		library,
		sources,
		compensations,
		item,
		anchor,
		open = $bindable(false),
	}: { library: Library; sources: Sources; compensations: NamedCurve[]; item: LibraryItem; anchor: HTMLElement | null; open?: boolean } = $props();

	type Role = 'none' | 'eq' | 'target';

	/** Each knob turns over `range` in steps of `step`. Typing can go past the range. */
	const ADJUST_FIELDS: { field: keyof Adjustments; label: string; unit: string; step: number; range: [number, number] }[] = [
		{ field: 'bass', label: 'Bass', unit: 'dB', step: 0.5, range: [-12, 12] },
		{ field: 'tilt', label: 'Tilt', unit: 'dB/oct', step: 0.1, range: [-2, 2] },
		{ field: 'treble', label: 'Treble', unit: 'dB', step: 0.5, range: [-12, 12] },
		{ field: 'ear', label: 'Ear gain', unit: 'dB', step: 0.5, range: [-12, 12] },
	];

	let showSimilar = $state(false);
	let similarButton = $state<HTMLButtonElement | null>(null);
	let linkError = $state('');

	const drawn = $derived(library.drawn.get(item.id));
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
	const dfGuess = $derived.by(() => {
		const guess = sources.guessDf(item);
		if (!guess || !('id' in guess)) return guess;
		const df = compensations.find((compensation) => compensation.id === guess.id);
		return df ? { ...guess, name: df.name } : null;
	});

	const roleChoices = $derived([
		{ value: 'none' as Role, label: 'None' },
		...(isLine(item) ? [{ value: 'eq' as Role, label: 'EQ this', title: 'Fit an EQ that moves this curve toward the target' }] : []),
		...(isLine(item) ? [{ value: 'target' as Role, label: 'Target', title: 'The curve the EQ aims for' }] : []),
	]);
	const role = $derived<Role>(item.id === library.eq.measurementId ? 'eq' : item.id === library.eq.targetId ? 'target' : 'none');

	function setRole(next: Role) {
		const { measurementId, targetId } = library.eq;
		const without = (id: string | null) => (id === item.id ? null : id);
		if (next === 'eq') library.setEq({ measurementId: item.id, targetId: without(targetId) });
		else if (next === 'target') library.setEq({ targetId: item.id, measurementId: without(measurementId) });
		else library.setEq({ measurementId: without(measurementId), targetId: without(targetId) });
	}

	function smoothingLabel(smoothing: Smoothing): string {
		if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
		return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
	}
	const smoothingChoices = SMOOTHING_CHOICES.map((smoothing) => ({ value: String(smoothing), label: smoothingLabel(smoothing) }));

	/** Enough decimals to show the step, so 0.1 steps show 0.3 and whole steps show 3. */
	const stepDecimals = (step: number) => Math.max(0, -Math.floor(Math.log10(step)));

	function setAdjust(field: keyof Adjustments, value: number) {
		if (Number.isFinite(value)) library.change(item.id, { adjust: { ...item.adjust, [field]: value } });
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

	/** Saves the curve as drawn: DF off, smoothed, lined up, and worked out for an expression. */
	function save() {
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}
</script>

<Panel floating title={item.name} name bind:open {anchor} placeKey="curve" width={380}>
	<Section title="Role" help="role">
		{#if isLine(item)}
			<Segmented label="Role" stretch choices={roleChoices} value={role} onchange={setRole} />
		{/if}
		<Toggle pressed={library.flatId === item.id} title="Draw this curve flat, with the others relative to it" onchange={() => library.toggleFlat(item.id)}>Flat reference</Toggle>
	</Section>

	<Section title="Source">
		<TextField label="Name" value={item.name} onchange={(text) => library.change(item.id, { name: text.trim() || item.name })} />
		{#if item.link}
			<a class="source-link" href={item.link.url} target="_blank" rel="noopener noreferrer">{item.link.label}<Icon name="link" size={12} /></a>
		{/if}
		{#each parsed as [label, loaded] (label)}
			<p class="panel-note">{label}{loaded.note}</p>
			{#each loaded.warnings as warning, index (index)}<p class="panel-error warning">{warning}</p>{/each}
		{/each}
	</Section>

	{#if item.kind === 'expression'}
		<Section title="Expression" help="expression">
			<TextField mono value={item.expression} ariaLabel="Expression" invalid={!!drawn?.error} onchange={(text) => library.change(item.id, { expression: text })} />
			{#if drawn?.error}<p class="panel-error">{drawn.error}</p>{/if}
		</Section>
	{/if}

	<Section title="Drawing" help="drawing">
		{#if item.kind !== 'expression'}
			<DfField
				{compensations}
				value={item.df}
				customDf={item.customDf}
				status={item.dfStatus && item.dfStatus.df === item.df ? item.dfStatus : null}
				guess={dfGuess}
				onchoose={(id) => library.chooseDf(item.id, id)}
				onupload={(files) => sources.uploadDf(item.id, files)}
			/>
			{#if library.conversionOf(item)}
				<Toggle
					pressed={item.convert}
					disabled={!library.convertToReference}
					title={library.convertToReference ? 'Add the gap between its rig and a 5128, so it lines up with curves from any rig' : 'Converting is off for every curve, above the graph'}
					onchange={() => library.change(item.id, { convert: !item.convert })}>Match rigs</Toggle
				>
			{/if}
		{/if}
		<SelectField
			label="Smoothing"
			value={String(item.smoothing)}
			choices={smoothingChoices}
			onchange={(text) => library.change(item.id, { smoothing: text === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(text) })}
		/>
		<Toggle pressed={item.leveled} title="Shift it so pink noise through it sounds as loud as through the others" onchange={(leveled) => library.change(item.id, { leveled })}>Line up at 0 <span class="keep-case">dB</span></Toggle>
	</Section>

	{#if item.kind !== 'bounds'}
		<Section title="Adjust" help="adjust">
			<div class="knobs">
				{#each ADJUST_FIELDS as { field, label, unit, step, range } (field)}
					<KnobField
						{label}
						{unit}
						value={item.adjust[field]}
						{range}
						bipolar
						resetTo={0}
						onturn={(value) => turnAdjust(field, value, step)}
						text={item.adjust[field].toFixed(stepDecimals(step))}
						onedit={(text) => setAdjust(field, Number(text))}
					/>
				{/each}
			</div>
			<TextField value="" placeholder="Paste a squig.link share link" ariaLabel="squig.link share link" invalid={linkError !== ''} onchange={readLink} />
			{#if linkError}<p class="panel-error">{linkError}</p>{/if}
		</Section>
	{/if}

	{#snippet actions()}
		{#if deviceMode.deviceKind}<IconButton bind:element={similarButton} icon="similar" label="Sounds like" title="Find headphones that sound like this" pressed={showSimilar} onclick={() => (showSimilar = !showSimilar)} />{/if}
		<IconButton icon="download" label="Save" title="Save as a frequency and dB text file, as drawn" disabled={!drawn || !!drawn.error} onclick={save} />
		<IconButton icon="trash" label="Remove {item.name}" title="Remove" onclick={() => library.remove(item.id)} />
	{/snippet}
</Panel>

{#if showSimilar}
	<SimilarPanel {library} {sources} {item} anchor={similarButton} bind:open={showSimilar} />
{/if}

<style>
	.source-link {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		align-self: flex-start;
		padding: 0 var(--pad);
		line-height: var(--text-line);
	}
	.warning {
		color: var(--warning);
	}
	.knobs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-stack) var(--space-inline);
	}
</style>
