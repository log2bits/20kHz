<script lang="ts">
	// What the EQ moves toward what, and how closely.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice } from '../../ui/SelectField.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import Icon from '../../ui/Icon.svelte';
	import FitPanel from './FitPanel.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, library }: { studio: Studio; library: Library } = $props();

	const FIT_CHOICES = [
		{ value: 'within', label: 'Within error', title: 'Leave misses that look like how measurements of one headphone disagree' },
		{ value: 'exact', label: 'Exactly', title: 'Fit every bump of the target' },
	] as const;
	const NO_TARGET = '';

	let showFit = $state(false);
	let gearButton = $state<HTMLButtonElement | null>(null);

	const choiceOf = (item: LibraryItem, disabledId: string | null): Choice => ({ value: item.id, label: `c${item.tag} ${item.name}`, disabled: item.id === disabledId });
	const measurementChoices = $derived(library.items.filter(isLine).map((item) => choiceOf(item, library.eq.targetId)));
	const targetChoices = $derived([{ value: NO_TARGET, label: 'Pick a target', disabled: true }, ...library.items.map((item) => choiceOf(item, library.eq.measurementId))]);
	/** Bounds already are a band, so there's no error to fit within. */
	const targetIsLine = $derived(isLine(library.target));
</script>

<Section title="Goal" help="goal">
	{#snippet action()}
		<button bind:this={gearButton} class="row-button" onclick={() => (showFit = !showFit)} aria-expanded={showFit} aria-label="Fit settings" title="Fit settings"><Icon name="gear" size={12} /></button>
	{/snippet}
	<SelectField label="EQ" value={library.eq.measurementId ?? ''} choices={measurementChoices} onchange={(id) => library.setEq({ measurementId: id })} />
	<SelectField label="To" value={library.eq.targetId ?? NO_TARGET} choices={targetChoices} onchange={(id) => library.setEq({ targetId: id || null })} />
	{#if targetIsLine}
		<Segmented label="How closely to fit" stretch choices={[...FIT_CHOICES]} value={library.eq.withinError ? 'within' : 'exact'} onchange={(fit) => library.setEq({ withinError: fit === 'within' })} />
	{/if}
</Section>

<FitPanel {studio} anchor={gearButton} bind:open={showFit} />
