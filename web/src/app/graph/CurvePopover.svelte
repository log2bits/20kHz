<script lang="ts">
	// A curve's settings, opened from the legend. How it's drawn comes first. Its DF sits below,
	// since only people who know what a DF is will want to change it. Which curve the EQ fits and
	// aims for is picked on the EQ page.
	import Select from '../ui/Select.svelte';
	import Switch from '../ui/Switch.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import DfMark from '../ui/DfMark.svelte';
	import DfGuide from '../ui/DfGuide.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import SimilarPopover from './SimilarPopover.svelte';
	import { PSYCHOACOUSTIC } from '../../lib/curveMath';
	import { smoothingLabel } from '../smoothingLabel';
	import { NO_COMPENSATION, SMOOTHING_CHOICES, type CurveItem, type Display, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { curveText } from '../../lib/curveExport';
	import { saveText } from '../../lib/imageExport';
	import { tagList } from '../../lib/expression';

	const PERCENT = 100;
	const SHOW_CHOICES: { value: Display; label: string }[] = [
		{ value: 'solid', label: 'Normal' },
		{ value: 'faint', label: 'Faint' },
		{ value: 'hidden', label: 'Hidden' },
	];
	type LineStyle = 'solid' | 'dashed';

	let { item, library, sources, compensations }: { item: LibraryItem; library: Library; sources: Sources; compensations: NamedCurve[] } = $props();

	const isBounds = $derived(item.kind === 'bounds');
	const styleChoices = $derived<{ value: LineStyle; label: string }[]>([
		{ value: 'solid', label: isBounds ? 'Shaded' : 'Solid' },
		{ value: 'dashed', label: isBounds ? 'Hatched' : 'Dashed' },
	]);

	function setSmoothing(text: string) {
		library.change(item.id, { smoothing: text === PSYCHOACOUSTIC ? PSYCHOACOUSTIC : Number(text) });
	}

	/** What the guesser makes of a curve with no DF: its top verdict, and the DF it likes best
	 *  even when that isn't its top verdict, so there's always one to try. */
	function guessOf(curve: CurveItem) {
		if (curve.df !== NO_COMPENSATION || curve.average) return null;
		const guesses = sources.dfGuesses(curve);
		const top = guesses[0];
		if (!top) return null;
		const percent = (probability: number) => Math.round(probability * PERCENT);
		const bestDf = guesses.flatMap((guess) => {
			if (!('id' in guess)) return [];
			const guessedId = guess.id;
			const df = compensations.find((compensation) => compensation.id === guessedId);
			return df ? [{ df, sureness: percent(guess.probability) }] : [];
		})[0];
		return { looks: top.looks, hasDf: 'id' in top, sureness: percent(top.probability), bestDf };
	}
	let similarButton = $state<HTMLButtonElement | null>(null);
	let showSimilar = $state(false);
	let guideButton = $state<HTMLButtonElement | null>(null);
	let showGuide = $state(false);
	const guess = $derived(item.kind === 'curve' ? guessOf(item) : null);
	const drawn = $derived(library.drawn.get(item.id));
	const inputs = $derived(item.kind === 'expression' ? library.inputsOf(item) : []);

	/** The curve as drawn: DF off, smoothed, lined up, and worked out for an expression. */
	function download() {
		if (drawn && !drawn.error) saveText(curveText(item.name, drawn), item.name);
	}

	const VERDICTS = {
		measurement: 'a measurement',
		target: 'a target',
		compensated_measurement: 'a measurement that is already compensated',
		compensated_target: 'a target that is already compensated',
		unknown: "neither a measurement nor a target, like a speaker, so its shape doesn't match any DF well",
	};
</script>

<div class="title">
	<Swatch color={library.colorOf(item)} dashed={item.dashed} band={isBounds} />
	<span class="name">{item.name}</span>
</div>

{#if item.kind === 'expression'}
	{@const expression = item}
	<label class="field">
		<span class="label">Expression</span>
		<input class="numbers field-box expression" value={expression.expression} spellcheck="false" onchange={(event) => library.change(expression.id, { expression: event.currentTarget.value })} />
	</label>
	{#if drawn?.error}<p class="note problem">{drawn.error}</p>{/if}
	<div class="stone">
		<button class="text-button" disabled={!!drawn?.error} onclick={() => library.freeze(expression.id)}>Set in stone</button>
		<p class="note">
			Keeps the curve it draws now and stops following {inputs.length > 0 ? tagList(inputs.map((input) => input.tag)) : 'its inputs'}, so they can be removed. Removing one of them does this on its own.
		</p>
	</div>
{/if}

<div class="field">
	<span class="label">Show</span>
	<Segmented value={item.display} choices={SHOW_CHOICES} label="Show" onchange={(display: Display) => library.change(item.id, { display })} />
</div>
<div class="field">
	<span class="label">{isBounds ? 'Fill' : 'Line'}</span>
	<Segmented value={item.dashed ? 'dashed' : 'solid'} choices={styleChoices} label={isBounds ? 'Fill' : 'Line'} onchange={(style: LineStyle) => library.change(item.id, { dashed: style === 'dashed' })} />
</div>
<div class="field">
	<span class="label">Smoothing</span>
	<Select ariaLabel="Smoothing" value={String(item.smoothing)} choices={SMOOTHING_CHOICES.map((smoothing) => ({ value: String(smoothing), label: smoothingLabel(smoothing) }))} onchange={setSmoothing} />
</div>
<div class="field" title="Draws every other curve relative to this one, so this one lies flat at 0 dB">
	<span class="label">Flat</span>
	<Switch label="Others relative to this" checked={library.flatId === item.id} onchange={() => library.toggleFlat(item.id)}>Others relative to this</Switch>
</div>

{#if item.kind === 'curve' && deviceMode.current !== 'raw'}
	<div class="advanced">
		<div class="field with-info">
			<span class="label">DF</span>
			<Select ariaLabel="DF" value={item.df} choices={[{ value: NO_COMPENSATION, label: 'None' }, ...compensations.map((compensation) => ({ value: compensation.id, label: compensation.name }))]} onchange={(df) => library.chooseDf(item.id, df)} />
			<button bind:this={guideButton} class="bare-icon" class:open={showGuide} aria-label="Which DF to use" title="Which DF to use" onclick={() => (showGuide = !showGuide)}><Icon name="info" size={15} /></button>
		</div>
		<Popover bind:open={showGuide} anchor={guideButton} label="Which DF to use" width={380}>
			<DfGuide current={item.df} />
		</Popover>
		{#if item.average && item.df === NO_COMPENSATION}
			<p class="note">Already compensated, so None is correct. Each measurement had its own DF taken off before they were averaged.</p>
		{:else if item.dfStatus && item.dfStatus.df === item.df}
			<p class="note"><DfMark status={item.dfStatus} /><span>{item.dfStatus.text}</span></p>
		{/if}
		{#if guess}
			<div class="guess">
				{#if guess.hasDf && guess.bestDf}
					<p class="note">The guesser thinks it's {VERDICTS[guess.looks]} with the {guess.bestDf.df.name}, {guess.bestDf.sureness}% sure.</p>
				{:else if !guess.hasDf}
					<p class="note">
						The guesser thinks it's {VERDICTS[guess.looks]}, {guess.sureness}% sure.{#if guess.bestDf}{' '}Its best DF pick is the {guess.bestDf.df.name}, {guess.bestDf.sureness}% sure.{/if}
					</p>
				{/if}
				{#if guess.bestDf}
					<button class="text-button" onclick={() => library.chooseDf(item.id, guess.bestDf!.df.id)}>Use the {guess.bestDf.df.name} anyway</button>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<div class="actions">
	{#if item.link}<a href={item.link.url} target="_blank" rel="noreferrer">Open on {item.link.label}</a>{/if}
	<span class="spacer"></span>
	<button bind:this={similarButton} class="text-button" disabled={!drawn || !!drawn.error || item.kind === 'bounds'} title="Products in the database that sound closest to this" onclick={() => (showSimilar = !showSimilar)}>Similar</button>
	<button class="text-button" disabled={!drawn || !!drawn.error} title="Save the curve as drawn, as a text file" onclick={download}><Icon name="download" size={14} />Download .txt</button>
	<button class="text-button" onclick={() => library.remove(item.id)}>Remove</button>
</div>

<SimilarPopover {library} {sources} {item} anchor={similarButton} bind:open={showSimilar} />

<style>
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.field {
		display: grid;
		grid-template-columns: 74px minmax(0, 1fr);
		align-items: center;
		column-gap: 10px;
		min-height: 32px;
	}
	.with-info {
		grid-template-columns: 74px minmax(0, 1fr) auto;
	}
	.label {
		color: var(--text-quiet);
	}
	.advanced {
		margin-top: 8px;
		padding-top: 6px;
		border-top: 1px solid var(--line-strong);
	}
	.note {
		display: flex;
		gap: 8px;
		margin: 6px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.guess {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
	}
	.guess .text-button {
		margin-left: -8px;
		color: var(--accent);
	}
	.actions {
		display: flex;
		align-items: center;
		margin-top: 12px;
	}
	.actions .text-button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.spacer {
		flex: 1;
	}
	.expression {
		height: 26px;
	}
	.problem {
		color: var(--warning-text);
	}
	.stone {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		margin: 4px 0 8px;
	}
	.stone .text-button {
		margin-left: -8px;
		color: var(--accent);
	}
	.stone .note {
		margin-top: 0;
	}
</style>
