<script lang="ts">
	// Which curve to EQ and what it should sound like, as two questions, for the EQ node's
	// inspector. The EQ screen asks the same two in its column and its Auto EQ panel.
	import Section from '../ui/Section.svelte';
	import Select from '../ui/Select.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import type { Library } from '../../lib/library.svelte';

	let { library, goals }: { library: Library; goals: GoalChoices } = $props();
</script>

<Section title="Which curve?">
	<Select ariaLabel="The curve to EQ" value={library.eq.measurementId ?? NOTHING} choices={[{ value: NOTHING, label: 'Pick a curve', disabled: true }, ...goals.measurementChoices]} onchange={(id) => void goals.pickMeasurement(id)} />
	<ApproximateSwitch {library} curve={library.measurement} />
</Section>
<Section title="What should it sound like?">
	<Select ariaLabel="The target" value={goals.targetValue} choices={goals.targetChoices} onchange={(value) => void goals.pickTarget(value)} />
	<ApproximateSwitch {library} curve={library.target} defaultOn={false} />
</Section>
