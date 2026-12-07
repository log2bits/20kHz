<script lang="ts">
	// What the EQ moves toward what, and how closely.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice } from '../../ui/SelectField.svelte';
	import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';

	let { library }: { library: Library } = $props();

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
</Section>
