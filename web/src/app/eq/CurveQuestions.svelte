<script lang="ts">
	// What the EQ accounts for in a curve it uses, the one being EQ'd or the goal, asked of each
	// on its own. A target measured in your own ears can be EQ'd toward from a rig measurement.
	// When the question changes nothing for the curve it's grayed out, and its hover says why.
	// The details popover says what the adjustment does.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import type { Library, LineItem } from '../../lib/library.svelte';
	import type { DeviceKind } from '../../lib/types';

	type Answer = 'yes' | 'no';
	const YES_NO: { value: Answer; label: string }[] = [
		{ value: 'yes', label: 'Yes' },
		{ value: 'no', label: 'No' },
	];
	const HEADINGS = { measurement: 'About this curve', goal: 'About the goal' };
	const QUESTION = 'Account for ear anatomy differences?';
	const HELP = "Ears move where the peaks and dips land. Say no when it was measured in your own ears, like with in-ear mics, since your ears are already in it.";
	const NO_EARS_REASON = 'Raw draws curves as measured, with no kind of headphone to know whose ears to use. This changes nothing here.';
	const WHAT_IT_DOES: Record<DeviceKind, string> = {
		over_ear: "it's averaged over how listeners' ears move its peaks and dips, from three open-back headphones measured on 648 people, taken off and put back on between fits",
		iem: "it's averaged over how ear canals and insertion depth move its peaks and dips, mostly in the treble, from one in-ear measured at 25 people's eardrums, reinserted 5 times each (the Hearpiece database by Denk and Kollmeier)",
	};

	let { library, curve, role }: { library: Library; curve: LineItem; role: 'measurement' | 'goal' } = $props();

	const earKind = $derived(library.earKind());
	const hasEars = $derived(earKind !== null);
	const averaged = $derived(library.averagesEars(curve));

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);
</script>

<div class="questions">
	<div class="heading">
		<span>{HEADINGS[role]}</span>
		<button bind:this={detailsButton} class="bare-icon" class:open={showDetails} aria-label="What the EQ fits" title="What the EQ fits" onclick={() => (showDetails = !showDetails)}><Icon name="info" size={15} /></button>
	</div>
	<div class="question" class:off={!hasEars} title={hasEars ? HELP : NO_EARS_REASON}>
		<span class="text">{QUESTION}</span>
		<Segmented
			label={QUESTION}
			disabled={!hasEars}
			value={curve.answers.accountsForEars ? 'yes' : 'no'}
			choices={YES_NO}
			onchange={(choice: Answer) => library.change(curve.id, { answers: { accountsForEars: choice === 'yes' } })}
		/>
	</div>
</div>

<Popover bind:open={showDetails} anchor={detailsButton} label="What the EQ fits" width={340}>
	{#if averaged && earKind}
		<p class="note">Before the EQ fits this curve, as close to the target as the filters allow, {WHAT_IT_DOES[earKind]}. So a sharp treble peak becomes the wider bump most people hear.</p>
	{:else}
		<p class="note">The EQ fits the curve as it is, as close to the target as the filters allow.</p>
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
</style>
