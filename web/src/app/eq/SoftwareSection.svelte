<script lang="ts">
	// Which EQ software the filters are for. Picking one fills in how many filters it has and
	// their limits, and the sliders open every setting to change by hand. What the software can
	// do is behind the (i). The EQ screen puts the export under it.
	import Section from '../ui/Section.svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import DevicePopover from './DevicePopover.svelte';
	import Icon from '../ui/Icon.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import type { Snippet } from 'svelte';
	import { slotsOf } from '../../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { DeviceProfile } from '../../lib/types';

	let { studio, setup, children }: { studio: Studio; setup: Setup; children?: Snippet } = $props();

	const NO_SOFTWARE = '';
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const GROUPS = [
		{ group: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ group: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	let showSettings = $state(false);
	let settingsButton = $state<HTMLButtonElement | null>(null);
	const customLabel = $derived(setup.profile && setup.profileName === CUSTOM_PROFILE ? `Custom: ${setup.profile.name}` : 'Custom, start blank');
	const choosing = $derived(setup.profileName === CUSTOM_PROFILE && setup.slots.length === 0);
	const softwareChoices = $derived<(Choice | ChoiceGroup)[]>([
		{ value: NO_SOFTWARE, label: 'Pick EQ software', disabled: true },
		...GROUPS.map(({ group, matches }) => ({ group, choices: setup.allProfiles.filter(matches).map((profile) => ({ value: profile.name, label: profile.name })) })),
		{ value: CUSTOM_PROFILE, label: customLabel },
	]);
</script>

<Section title="Which EQ software?">
	<div class="pick">
		<Select ariaLabel="EQ software" value={choosing ? NO_SOFTWARE : setup.profileName} choices={softwareChoices} onchange={(name) => setup.chooseProfile(name)} />
		<button bind:this={settingsButton} class="bare-icon" class:open={showSettings} aria-label="Software settings" title="Every setting: filters, their limits, volume and the fit" disabled={!setup.profile} onclick={() => (showSettings = !showSettings)}>
			<Icon name="sliders" size={15} />
		</button>
		{#if setup.profile?.notes}
			<InfoButton title={setup.profileName ?? 'This software'}><p>{setup.profile.notes}</p></InfoButton>
		{/if}
	</div>
	{#if setup.loadError}<p class="note problem">{setup.loadError}</p>{/if}
	{@render children?.()}
</Section>

<DevicePopover {studio} {setup} anchor={settingsButton} bind:open={showSettings} />

<style>
	.pick {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.pick > :global(.select) {
		flex: 1;
	}
	.open {
		color: var(--text-main);
	}
	.note,
	.problem {
		margin: 4px 0 0;
	}
</style>
