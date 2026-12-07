<script lang="ts">
	// What the EQ moves toward what, and how closely.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice } from '../../ui/SelectField.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';

	let { library }: { library: Library } = $props();

	const AS_MEASURED = 'measured';
	const ESTIMATED = 'estimated';
	const MEASUREMENT_CHOICES = [
		{ value: AS_MEASURED, label: 'As is', title: 'Fit the curve exactly, every bump of it' },
		{
			value: ESTIMATED,
			label: 'Best guess',
			title: 'Lean the curve toward a typical headphone where few sites measured it or they disagree, mostly in the treble, then fit that.',
		},
	];
	const NO_TARGET = '';

	const choiceOf = (item: LibraryItem): Choice => ({ value: item.id, label: `c${item.tag} ${item.name}` });
	const lineChoices = $derived(library.items.filter(isLine).map(choiceOf));
	const targetChoices = $derived([{ value: NO_TARGET, label: 'Pick a target', disabled: true }, ...lineChoices]);

	/** Picking the curve the other side has swaps the two. */
	function pickMeasurement(id: string) {
		const { measurementId, targetId } = library.eq;
		library.setEq(id === targetId ? { measurementId: id, targetId: measurementId } : { measurementId: id });
	}

	function pickTarget(id: string) {
		const { measurementId, targetId } = library.eq;
		library.setEq(id === measurementId ? { targetId: id, measurementId: targetId } : { targetId: id || null });
	}
</script>

<Section title="Goal" help="goal">
	<SelectField label="EQ" value={library.eq.measurementId ?? ''} choices={lineChoices} onchange={pickMeasurement} />
	<SelectField label="To" value={library.eq.targetId ?? NO_TARGET} choices={targetChoices} onchange={pickTarget} />
	{#if deviceMode.deviceKind}
		<Segmented
			label="Measurement"
			stretch
			choices={MEASUREMENT_CHOICES}
			value={library.eq.estimate ? ESTIMATED : AS_MEASURED}
			onchange={(choice) => library.setEq({ estimate: choice === ESTIMATED })}
		/>
	{/if}
</Section>
