<script lang="ts">
	// Two yes or no questions about a curve the EQ uses, the one being EQ'd or the goal: what
	// the EQ should account for before it fits. Each curve is asked on its own, since a target
	// measured in your own ears can be EQ'd toward from a rig measurement of someone else's
	// pair. A question that changes nothing for the curve is grayed out, and its hover says why.
	// The details popover says what the adjustments do.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import type { CurveAnswers } from '../../lib/curveAnswers';
	import type { Library, LineItem } from '../../lib/library.svelte';

	type Answer = 'yes' | 'no';
	const YES_NO: { value: Answer; label: string }[] = [
		{ value: 'yes', label: 'Yes' },
		{ value: 'no', label: 'No' },
	];
	const HEADINGS = { measurement: 'About this curve', goal: 'About the goal' };
	const NO_EARS_REASON = 'Only over-ear headphones get averaged over ears, in the Headphones mode. This changes nothing here.';
	const NO_MODEL_REASON = "The database only knows how measurements vary on the reference rig, in the Headphones or In-ear mode. This curve isn't on it, so this changes nothing here.";

	let { library, curve, role }: { library: Library; curve: LineItem; role: 'measurement' | 'goal' } = $props();

	const answers = $derived(curve.answers);
	const modeled = $derived(library.hasModel(curve));
	const hasEars = $derived(library.earsMatter());
	const adjustments = $derived(
		[
			modeled && library.estimates(curve) && 'Where sites measuring one product disagree, mostly in the treble, it leans toward a typical product, since a bump there might be the rig or the unit and not the product.',
			library.averagesEars(curve) && "It's averaged over how listeners' ears move its peaks and dips. Bigger ears put them lower, from 1042 measured ears. So a sharp treble peak becomes the wider, lower bump most people hear.",
		].filter((adjustment) => typeof adjustment === 'string'),
	);

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);

	function answer(change: Partial<CurveAnswers>) {
		library.change(curve.id, { answers: { ...answers, ...change } });
	}
</script>

{#snippet question(text: string, help: string, value: boolean, onanswer: (yes: boolean) => void, offReason: string | null)}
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
	{@render question(
		'Account for ear anatomy differences?',
		"Ears move a headphone's peaks and dips. Say no when it was measured in your own ears, like with in-ear mics, since your ears are already in it.",
		answers.accountsForEars,
		(yes) => answer({ accountsForEars: yes }),
		hasEars ? null : NO_EARS_REASON,
	)}
	{@render question(
		'Account for measurement errors and product variations?',
		'Rigs, seating and units disagree, mostly in the treble. Say no when it was measured on your own pair, or is a target drawn up by hand, so every bump is meant.',
		answers.accountsForErrors,
		(yes) => answer({ accountsForErrors: yes }),
		modeled ? null : NO_MODEL_REASON,
	)}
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
