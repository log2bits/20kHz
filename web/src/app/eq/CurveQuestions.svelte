<script lang="ts">
	// A few yes or no questions about the curve being EQ'd, for what the data can't tell. The
	// answers pick which errors the EQ allows for, and only the questions that change something
	// show. The details popover lists the errors they turned on and how big each gets.
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import { countedFor, ERROR_LABELS, type CurveAnswers } from '../../lib/errorKinds';
	import { DISPLAY_GRID } from '../../lib/curveMath';
	import { formatFrequency } from '../../lib/plot';
	import type { Library, LineItem } from '../../lib/library.svelte';

	type Answer = 'yes' | 'no';
	const YES_NO: { value: Answer; label: string }[] = [
		{ value: 'yes', label: 'Yes' },
		{ value: 'no', label: 'No' },
	];
	/** An average needs at least two sites. */
	const FEWEST_AVERAGED = 2;

	let { library, measurement, goal }: { library: Library; measurement: LineItem; goal: LineItem } = $props();

	const answers = $derived(measurement.answers);
	const parts = $derived(library.errorPartsOf(measurement, goal));
	const counted = $derived(countedFor(answers));
	const modeled = $derived(library.hasModel(measurement));
	const isUpload = $derived(measurement.kind === 'curve' && measurement.catalogId === null && measurement.average === null);
	const hasEars = $derived(parts.some((part) => part.kind === 'ears'));

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);

	function answer(change: Partial<CurveAnswers>) {
		library.change(measurement.id, { answers: { ...answers, ...change } });
	}

	/** Where an error is biggest, to say how much it matters in a few words. */
	function largest(sd: readonly number[]): string {
		let peak = 0;
		sd.forEach((value, point) => {
			if (value > sd[peak]) peak = point;
		});
		return `up to ${sd[peak].toFixed(1)} dB, at ${formatFrequency(DISPLAY_GRID[peak])}`;
	}
</script>

{#snippet question(text: string, help: string, value: boolean, onanswer: (yes: boolean) => void)}
	<div class="question" title={help}>
		<span class="text">{text}</span>
		<Segmented label={text} value={value ? 'yes' : 'no'} choices={YES_NO} onchange={(choice: Answer) => onanswer(choice === 'yes')} />
	</div>
{/snippet}

{#if modeled || hasEars}
	<div class="questions">
		<div class="heading">
			<span>About this curve</span>
			<button bind:this={detailsButton} class="bare-icon" class:open={showDetails} aria-label="Which errors the EQ allows for" title="Which errors the EQ allows for" onclick={() => (showDetails = !showDetails)}><Icon name="info" size={15} /></button>
		</div>
		{#if modeled}
			{@render question('Is it a measurement of your own pair?', 'Then the curve is your pair, so the EQ trusts every bump in it.', answers.ownPair, (yes) => answer({ ownPair: yes }))}
		{/if}
		{#if modeled && isUpload && !answers.ownPair}
			{@render question('Is it an average of several sites?', 'An average from several sites is surer of the model than one measurement.', answers.sites > 1, (yes) => answer({ sites: yes ? FEWEST_AVERAGED : 1 }))}
			{#if answers.sites > 1}
				<div class="question">
					<span class="text">How many sites?</span>
					<div class="count"><NumberInput label="How many sites" value={answers.sites} onchange={(text) => answer({ sites: Math.max(FEWEST_AVERAGED, Math.round(Number(text)) || FEWEST_AVERAGED) })} /></div>
				</div>
			{/if}
		{/if}
		{#if hasEars}
			{@render question('Was it measured in your own ears?', 'Like with in-ear mics. Then your ears are already in it. A dummy head is a no.', answers.ownEars, (yes) => answer({ ownEars: yes }))}
		{/if}
		{#if modeled && !answers.ownPair}
			{@render question('Only fix bumps that measurements usually agree on?', "Sites measuring the same headphone often disagree in the treble, so a bump there might not be real. Yes leans the curve toward a typical headphone there before fitting.", library.eq.estimate, (yes) => library.setEq({ estimate: yes }))}
		{/if}
	</div>

	<Popover bind:open={showDetails} anchor={detailsButton} label="Which errors the EQ allows for" width={340}>
		<p class="note">The answers pick which of these count. They add up to the likely range on the graph, and a miss inside it counts for less against keeping the EQ simple.</p>
		<div class="parts">
			{#each parts as part (part.kind)}
				<div class="part" class:off={!counted[part.kind]}>
					<span class="name">{ERROR_LABELS[part.kind].label}</span>
					<span class="numbers size">{counted[part.kind] ? largest(part.sd) : 'not counted'}</span>
				</div>
				<p class="note">{ERROR_LABELS[part.kind].help}</p>
			{/each}
		</div>
	</Popover>
{/if}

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
	.count {
		display: flex;
	}
	.parts {
		display: flex;
		flex-direction: column;
		margin-top: 8px;
	}
	.part {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		margin-top: 8px;
		font-weight: 600;
	}
	.part.off {
		color: var(--text-off);
	}
	.size {
		font-weight: 400;
		color: var(--text-quiet);
	}
	.note {
		margin: 2px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
</style>
