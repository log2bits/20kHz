<script lang="ts">
	// A curve's settings, opened from the legend. How it's drawn comes first. Its DF sits below,
	// since only people who know what a DF is will want to change it. Which curve the EQ fits and
	// aims for is picked on the EQ page.
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import DfMark from '../ui/DfMark.svelte';
	import DfGuide from '../ui/DfGuide.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import { PSYCHOACOUSTIC, type Smoothing } from '../../lib/curveMath';
	import { NO_COMPENSATION, SMOOTHING_CHOICES, type CurveItem, type Display, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { NamedCurve } from '../../lib/types';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { spreadText } from '../../lib/averages';

	const PERCENT = 100;
	const SHOW_CHOICES: { value: Display; label: string }[] = [
		{ value: 'solid', label: 'Normal' },
		{ value: 'faint', label: 'Faint' },
		{ value: 'hidden', label: 'Hidden' },
	];
	type LineStyle = 'solid' | 'dashed';
	type SpreadChoice = 'shown' | 'hidden';
	const SPREAD_CHOICES: { value: SpreadChoice; label: string }[] = [
		{ value: 'shown', label: 'Shown' },
		{ value: 'hidden', label: 'Hidden' },
	];

	let { item, library, sources, compensations }: { item: LibraryItem; library: Library; sources: Sources; compensations: NamedCurve[] } = $props();

	const isBounds = $derived(item.kind === 'bounds');
	const styleChoices = $derived<{ value: LineStyle; label: string }[]>([
		{ value: 'solid', label: isBounds ? 'Shaded' : 'Solid' },
		{ value: 'dashed', label: isBounds ? 'Hatched' : 'Dashed' },
	]);

	function smoothingLabel(smoothing: Smoothing): string {
		if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
		return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
	}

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
	let guideButton = $state<HTMLButtonElement | null>(null);
	let showGuide = $state(false);
	const guess = $derived(item.kind === 'curve' ? guessOf(item) : null);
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

<div class="field">
	<span class="label">Show</span>
	<Segmented value={item.display} choices={SHOW_CHOICES} label="Show" onchange={(display: Display) => library.change(item.id, { display })} />
</div>
<div class="field">
	<span class="label">{isBounds ? 'Fill' : 'Line'}</span>
	<Segmented value={item.dashed ? 'dashed' : 'solid'} choices={styleChoices} label={isBounds ? 'Fill' : 'Line'} onchange={(style: LineStyle) => library.change(item.id, { dashed: style === 'dashed' })} />
</div>
{#if item.average?.spread}
	<div class="field" title={spreadText(item.average)}>
		<span class="label">Band</span>
		<Segmented value={item.showSpread ? 'shown' : 'hidden'} choices={SPREAD_CHOICES} label="Band" onchange={(choice: SpreadChoice) => library.change(item.id, { showSpread: choice === 'shown' })} />
	</div>
{/if}
<div class="field">
	<span class="label">Smoothing</span>
	<select value={String(item.smoothing)} onchange={(event) => setSmoothing(event.currentTarget.value)}>
		{#each SMOOTHING_CHOICES as smoothing (smoothing)}
			<option value={String(smoothing)}>{smoothingLabel(smoothing)}</option>
		{/each}
	</select>
</div>
<label class="field" title="Draws every other curve relative to this one, so this one lies flat at 0 dB">
	<span class="label">Flat</span>
	<span class="check"><input type="checkbox" checked={library.flatId === item.id} onchange={() => library.toggleFlat(item.id)} />Others relative to this</span>
</label>

{#if item.kind === 'curve' && deviceMode.current !== 'raw'}
	<div class="advanced">
		<div class="field with-info">
			<span class="label">DF</span>
			<select value={item.df} onchange={(event) => library.chooseDf(item.id, event.currentTarget.value)}>
				<option value={NO_COMPENSATION}>None</option>
				{#each compensations as compensation (compensation.id)}
					<option value={compensation.id}>{compensation.name}</option>
				{/each}
			</select>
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
	<button class="text-button" onclick={() => library.remove(item.id)}>Remove</button>
</div>

<style>
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 10px;
		font-weight: 600;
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
	.check {
		display: flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
	select {
		height: 26px;
		min-width: 0;
		padding: 0 6px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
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
		color: var(--amber);
	}
	.actions {
		display: flex;
		align-items: center;
		margin-top: 10px;
		padding-top: 8px;
		border-top: 1px solid var(--line-strong);
	}
	.spacer {
		flex: 1;
	}
</style>
