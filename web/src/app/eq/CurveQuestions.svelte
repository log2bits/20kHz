<script lang="ts">
	// A few yes or no questions about a curve the EQ uses, the one being EQ'd or a measured
	// goal, for what the data can't tell. The answers pick how the curve is adjusted before the
	// EQ fits it, and only the questions that change something show. The details popover says
	// what the adjustments are. Every question always shows. One that changes nothing for this
	// curve is grayed out, and its hover says why.
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import type { CurveAnswers } from '../../lib/curveAnswers';
	import type { Library, LineItem } from '../../lib/library.svelte';

	type Answer = 'yes' | 'no';
	const YES_NO: { value: Answer; label: string }[] = [
		{ value: 'yes', label: 'Yes' },
		{ value: 'no', label: 'No' },
	];
	/** An average needs at least two measurements. */
	const FEWEST_AVERAGED = 2;

	let { library, curve, role }: { library: Library; curve: LineItem; role: 'measurement' | 'goal' } = $props();
	const HEADINGS = { measurement: 'About this curve', goal: 'About the goal' };

	const answers = $derived(curve.answers);
	const modeled = $derived(library.hasModel(curve));
	/** A database average knows how many sites it averages. */
	const knowsItsCount = $derived(curve.kind === 'curve' && curve.average !== null);
	// Each curve is asked on its own. A target measured carefully in your own ears can be EQ'd
	// toward from a rig measurement nobody knows much about.
	const hasEars = $derived(library.earsMatter());
	const noModelReason = $derived(
		curve.kind === 'expression'
			? 'An expression mixes curves, so there is no typical product to lean it toward. This changes nothing here.'
			: "The database has no model of how measurements of this kind of curve vary, for this mode and DF. This changes nothing here.",
	);
	const noEarsReason = 'Only over-ear headphones get averaged over ears, in the Headphones mode. This changes nothing here.';
	const adjustments = $derived(
		[
			modeled && library.estimates(curve) && 'Where sites measuring this model disagree, mostly in the treble, it leans toward a typical headphone, since a bump there might not be real. More sites make it trust the curve more.',
			library.averagesEars(curve) && "It's averaged over how listeners' ears move its peaks and dips. Bigger ears put them lower, from 1042 measured ears. So a sharp treble peak becomes the wider, lower bump most people hear.",
		].filter((adjustment) => typeof adjustment === 'string'),
	);

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);

	function answer(change: Partial<CurveAnswers>) {
		library.change(curve.id, { answers: { ...answers, ...change } });
	}
</script>

{#snippet question(text: string, help: string, value: boolean, onanswer: (yes: boolean) => void, offReason: string | null = null)}
	<div class="question" class:off={offReason !== null} title={offReason ?? help}>
		<span class="text">{text}</span>
		<Segmented label={text} disabled={offReason !== null} value={value ? 'yes' : 'no'} choices={YES_NO} onchange={(choice: Answer) => onanswer(choice === 'yes')} />
	</div>
{/snippet}

<div class="questions">
	<div class="heading">
		<span>{HEADINGS[role]}</span>
		<button bind:this={detailsButton} class="bare-icon" class:open={showDetails} aria-label="What the EQ fits" title="What the EQ fits" onclick={() => (showDetails = !showDetails)}><Icon name="info" size={15} /></button>
	</div>
	{@render question('Is it a measurement of your own pair?', 'Then the curve is your pair, so the EQ trusts every bump in it.', answers.ownPair, (yes) => answer({ ownPair: yes }), modeled ? null : noModelReason)}
	{@render question(
		'Is it an average of several measurements?',
		'From different sites or rigs. They disagree, mostly in the treble, so where they usually do, the EQ leans the curve toward a typical headphone. The more measurements it averages, the more of its bumps the EQ trusts.',
		knowsItsCount || answers.sites > 1,
		(yes) => answer({ sites: yes ? FEWEST_AVERAGED : 1 }),
		!modeled ? noModelReason : knowsItsCount ? 'It is an average from the database, which knows how many sites it averages.' : answers.ownPair ? 'A measurement of your own pair is trusted as it is, so this changes nothing.' : null,
	)}
	{#if modeled && !knowsItsCount && !answers.ownPair && answers.sites > 1}
		<div class="question">
			<span class="text" title="Measurements from one site agree more than ones from different sites, so count the sites, or the rigs.">From how many sites?</span>
			<div class="count"><NumberInput label="From how many sites" value={answers.sites} onchange={(text) => answer({ sites: Math.max(FEWEST_AVERAGED, Math.round(Number(text)) || FEWEST_AVERAGED) })} /></div>
		</div>
	{/if}
	{@render question('Was it measured in your own ears?', 'Like with in-ear mics. Then your ears are already in it. A dummy head is a no.', answers.ownEars, (yes) => answer({ ownEars: yes }), hasEars ? null : noEarsReason)}
</div>

<Popover bind:open={showDetails} anchor={detailsButton} label="What the EQ fits" width={340}>
	{#if adjustments.length === 0}
		<p class="note">The EQ fits the curve as it is, as close to the target as the filters allow.</p>
	{:else}
		<p class="note">Before the EQ fits this curve to the target, as close as the filters allow, the answers adjust it.</p>
		{#each adjustments as adjustment (adjustment)}<p class="note adjustment">{adjustment}</p>{/each}
	{/if}
</Popover>

<style>
	.questions {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 8px;
		padding-top: 8px;
		border-top: 1px solid var(--line-soft);
	}
	.heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.question {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 96px;
		align-items: center;
		column-gap: 10px;
		min-height: 34px;
	}
	.text {
		line-height: 1.3;
	}
	.off .text {
		color: var(--text-off);
	}
	.count {
		display: flex;
	}
	.note {
		margin: 2px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.adjustment {
		margin-top: 8px;
		color: var(--text-main);
	}
</style>
