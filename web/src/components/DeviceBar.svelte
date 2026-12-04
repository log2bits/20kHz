<script lang="ts">
	import { slotsOf } from '../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../lib/setup.svelte';
	import type { DeviceProfile } from '../lib/types';

	let { setup }: { setup: Setup } = $props();

	const MAX_FILTERS = 31;
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const PROFILE_GROUPS = [
		{ label: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ label: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	const profile = $derived(setup.profile);
</script>

<div class="device-bar">
	<label class="field device">
		<span>Device or app</span>
		<select value={setup.profileName} onchange={(event) => setup.chooseProfile(event.currentTarget.value)} title={profile?.notes}>
			<option value="" disabled>Pick a device or app</option>
			{#each PROFILE_GROUPS as group (group.label)}
				<optgroup label={group.label}>
					{#each setup.allProfiles.filter(group.matches) as option (option.name)}
						<option value={option.name}>{option.name}</option>
					{/each}
				</optgroup>
			{/each}
			<option value={CUSTOM_PROFILE}>{profile && setup.profileName === CUSTOM_PROFILE ? 'Custom' : 'Custom, start blank'}</option>
		</select>
	</label>
	{#if profile}
		<label class="field">
			<span>Filters</span>
			<input class="count" type="number" min="1" max={MAX_FILTERS} value={setup.slots.length} onchange={(event) => setup.setFilterCount(Number(event.currentTarget.value))} />
		</label>
		<div class="checks">
			<label><input type="checkbox" checked={profile.preamp} onchange={(event) => setup.editDevice({ preamp: event.currentTarget.checked })} /> Has a preamp</label>
			<label><input type="checkbox" checked={profile.cuts_only} onchange={(event) => setup.editDevice({ cuts_only: event.currentTarget.checked })} /> Cuts only</label>
			<label title="Off keeps the order you drag them into">
				<input type="checkbox" checked={!profile.keep_order} onchange={(event) => setup.editDevice({ keep_order: !event.currentTarget.checked })} /> List by frequency
			</label>
		</div>
	{/if}
</div>

<style>
	.device-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px 14px;
		min-width: 0;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 11.5px;
		color: var(--text-secondary);
	}
	.device {
		min-width: 0;
	}
	select,
	input.count {
		height: 30px;
		box-sizing: border-box;
		font-size: 13px;
	}
	select {
		max-width: 100%;
		width: 16em;
	}
	.count {
		width: 4.5em;
	}
	.checks {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		padding-bottom: 6px;
		font-size: 13px;
	}
	.checks label {
		display: flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
</style>
