<script lang="ts">
	// What the EQ moves toward what, and how closely.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice } from '../../ui/SelectField.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import { canMeasure, DEFAULT_ERROR_COVERAGE, isLine, type Library, type LibraryItem } from '../../lib/library.svelte';

	let { library }: { library: Library } = $props();

	/** Exactly, then shares of the error in the measurement and the target to allow for. */
	const COVERAGE_CHOICES = [
		{ value: '0', label: 'Exact', title: 'Fit every bump of the target' },
		...[0.5, 0.68, 0.9, 0.95].map((coverage) => ({
			value: String(coverage),
			label: `${Math.round(coverage * 100)}%`,
			title: `Leave misses inside ${Math.round(coverage * 100)}% of the error in the measurement and the target${coverage === DEFAULT_ERROR_COVERAGE ? ', one standard deviation' : ''}`,
		})),
	];
	const NO_TARGET = '';

	const choiceOf = (item: LibraryItem, disabledId: string | null): Choice => ({ value: item.id, label: `c${item.tag} ${item.name}`, disabled: item.id === disabledId });
	const measurementChoices = $derived(library.items.filter(canMeasure).map((item) => choiceOf(item, library.eq.targetId)));
	const targetChoices = $derived([{ value: NO_TARGET, label: 'Pick a target', disabled: true }, ...library.items.map((item) => choiceOf(item, library.eq.measurementId))]);
	/** Bounds already are a band, so there's no error to fit within. */
	const targetIsLine = $derived(isLine(library.target));
</script>

<Section title="Goal" help="goal">
	<SelectField label="EQ" value={library.eq.measurementId ?? ''} choices={measurementChoices} onchange={(id) => library.setEq({ measurementId: id })} />
	<SelectField label="To" value={library.eq.targetId ?? NO_TARGET} choices={targetChoices} onchange={(id) => library.setEq({ targetId: id || null })} />
	{#if library.target}
		<Segmented label="Allow for error" stretch choices={COVERAGE_CHOICES} value={String(library.eq.errorCoverage)} onchange={(coverage) => library.setEq({ errorCoverage: Number(coverage) })} />
	{/if}
</Section>
