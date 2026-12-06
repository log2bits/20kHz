<script lang="ts">
	// Which EQ software the filters are for. Picking one fills in the filters and their
	// limits, and Edit constraints opens them, along with how the fit runs.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice, type ChoiceGroup } from '../../ui/SelectField.svelte';
	import ConstraintsPanel from './ConstraintsPanel.svelte';
	import { slotsOf } from '../../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { DeviceProfile } from '../../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const NO_SOFTWARE = '';
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const GROUPS = [
		{ group: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ group: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	let showConstraints = $state(false);
	let constraintsButton = $state<HTMLButtonElement | null>(null);

	const choices = $derived.by((): (Choice | ChoiceGroup)[] => [
		{ value: NO_SOFTWARE, label: 'Pick EQ software', disabled: true },
		...GROUPS.map(({ group, matches }) => ({ group, choices: setup.allProfiles.filter(matches).map((profile) => ({ value: profile.name, label: profile.name })) })),
		{ value: CUSTOM_PROFILE, label: setup.profile && setup.profileName === CUSTOM_PROFILE ? `Custom: ${setup.profile.name}` : 'Custom, start blank' },
	]);
</script>

<Section title="Software" help="software">
	<SelectField label="For" value={setup.profileName} {choices} onchange={(name) => setup.chooseProfile(name)} />
	<div class="button-row">
		<button bind:this={constraintsButton} onclick={() => (showConstraints = !showConstraints)} aria-expanded={showConstraints} disabled={!setup.profile}>Edit constraints</button>
	</div>
	{#if setup.loadError}<p class="panel-error">{setup.loadError}</p>{/if}
</Section>

<ConstraintsPanel {studio} {setup} anchor={constraintsButton} bind:open={showConstraints} />
