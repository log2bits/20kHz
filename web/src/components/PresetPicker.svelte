<script lang="ts">
	// Which device or app the EQ is for. It fills in the filters and limits, and all of them stay editable.
	import { slotsOf } from '../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../lib/setup.svelte';
	import type { DeviceProfile } from '../lib/types';

	let { setup }: { setup: Setup } = $props();

	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const PRESET_GROUPS = [
		{ label: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ label: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];
</script>

<label class="preset" title="The device or app the EQ is for. It fills in the filters and their limits, and they all stay editable.">
	<span class="for">for</span>
	<select value={setup.profileName} onchange={(event) => setup.chooseProfile(event.currentTarget.value)}>
		<option value="" disabled>Pick a device or app</option>
		{#each PRESET_GROUPS as group (group.label)}
			<optgroup label={group.label}>
				{#each setup.allProfiles.filter(group.matches) as option (option.name)}
					<option value={option.name}>{option.name}</option>
				{/each}
			</optgroup>
		{/each}
		<option value={CUSTOM_PROFILE}>{setup.profile && setup.profileName === CUSTOM_PROFILE ? 'Custom' : 'Custom, start blank'}</option>
	</select>
</label>

<style>
	.preset {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--faint);
	}
	select {
		max-width: 18em;
	}
</style>
