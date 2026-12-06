<script lang="ts">
	// Which EQ app or device the filters are for. Picking one fills in the filters and their
	// limits, and Constraints opens them, along with how the fit runs.
	import Section from '../../ui/Section.svelte';
	import SelectField, { type Choice, type ChoiceGroup } from '../../ui/SelectField.svelte';
	import DevicePanel from './DevicePanel.svelte';
	import { slotsOf } from '../../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { DeviceProfile } from '../../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	const NO_DEVICE = '';
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const GROUPS = [
		{ group: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ group: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	let showDevice = $state(false);
	let constraintsButton = $state<HTMLButtonElement | null>(null);

	const choices = $derived.by((): (Choice | ChoiceGroup)[] => [
		{ value: NO_DEVICE, label: 'Pick a device or app', disabled: true },
		...GROUPS.map(({ group, matches }) => ({ group, choices: setup.allProfiles.filter(matches).map((profile) => ({ value: profile.name, label: profile.name })) })),
		{ value: CUSTOM_PROFILE, label: setup.profile && setup.profileName === CUSTOM_PROFILE ? `Custom: ${setup.profile.name}` : 'Custom, start blank' },
	]);
</script>

<Section title="Device" help="device">
	<div class="device">
		<SelectField label="For" value={setup.profileName} {choices} onchange={(name) => setup.chooseProfile(name)} />
		<button bind:this={constraintsButton} onclick={() => (showDevice = !showDevice)} aria-expanded={showDevice} disabled={!setup.profile}>Constraints</button>
	</div>
	{#if setup.loadError}<p class="panel-error">{setup.loadError}</p>{/if}
</Section>

<DevicePanel {studio} {setup} anchor={constraintsButton} bind:open={showDevice} />

<style>
	.device {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-inline);
	}
</style>
