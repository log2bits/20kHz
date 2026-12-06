<script lang="ts">
	// What the EQ moves toward what, and how closely.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice } from '../../ui/SelectField.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';

	let { library }: { library: Library } = $props();

	const AS_MEASURED = 'measured';
	const ESTIMATED = 'estimated';
	const MEASUREMENT_CHOICES = [
		{ value: AS_MEASURED, label: 'As measured', title: 'Fit the measurement exactly, every bump of it' },
		{
			value: ESTIMATED,
			label: 'Estimated',
			title: "Fit what the headphone most likely measures like, from how much measurements of one headphone disagree at each frequency. It trusts the treble less, where they disagree most.",
		},
	];
	const NO_TARGET = '';

	const choiceOf = (item: LibraryItem, disabledId: string | null): Choice => ({ value: item.id, label: `c${item.tag} ${item.name}`, disabled: item.id === disabledId });
	const measurementChoices = $derived(library.items.filter(isLine).map((item) => choiceOf(item, library.eq.targetId)));
	const targetChoices = $derived([{ value: NO_TARGET, label: 'Pick a target', disabled: true }, ...library.items.filter(isLine).map((item) => choiceOf(item, library.eq.measurementId))]);
</script>

<Section title="Goal" help="goal">
	<SelectField label="EQ" value={library.eq.measurementId ?? ''} choices={measurementChoices} onchange={(id) => library.setEq({ measurementId: id })} />
	<SelectField label="To" value={library.eq.targetId ?? NO_TARGET} choices={targetChoices} onchange={(id) => library.setEq({ targetId: id || null })} />
	<Segmented
		label="Measurement"
		stretch
		choices={MEASUREMENT_CHOICES}
		value={library.eq.estimate ? ESTIMATED : AS_MEASURED}
		onchange={(choice) => library.setEq({ estimate: choice === ESTIMATED })}
	/>
</Section>
