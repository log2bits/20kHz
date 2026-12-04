<script lang="ts">
	import SlotLimits from './SlotLimits.svelte';
	import { sameSlot, SLOT_TYPE_LABELS, SLOT_TYPES, slotsOf } from '../lib/profileEdit';
	import { CUSTOM_PROFILE, type Setup } from '../lib/setup.svelte';
	import type { DeviceProfile, SlotType } from '../lib/types';

	let { setup }: { setup: Setup } = $props();

	const MAX_FILTERS = 31;
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const PROFILE_GROUPS = [
		{ label: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ label: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	const profile = $derived(setup.profile);
	const slots = $derived(setup.slots);
	const allSame = $derived(slots.every((slot) => sameSlot(slot, slots[0])));

	function numberFrom(text: string): number | null {
		const value = Number(text);
		return text.trim() === '' || !Number.isFinite(value) ? null : value;
	}

	function toggleType(type: SlotType, on: boolean) {
		const current = profile?.type_choices ?? [];
		const next = SLOT_TYPES.filter((choice) => (choice === type ? on : current.includes(choice)));
		setup.editDevice({ type_choices: next.length > 0 ? next : undefined });
	}

	function download() {
		if (!profile) return;
		const blob = new Blob([JSON.stringify({ ...$state.snapshot(profile), slots }, null, '\t')], { type: 'application/json' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(blob);
		link.download = `${profile.name}.json`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<div class="device">
	<div class="row">
		<label class="field grow">
			<span>Fill in from</span>
			<select value={setup.profileName} onchange={(event) => setup.chooseProfile(event.currentTarget.value)}>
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
				<input class="count" type="number" min="1" max={MAX_FILTERS} value={slots.length} onchange={(event) => setup.setFilterCount(Number(event.currentTarget.value))} />
			</label>
		{/if}
	</div>

	{#if profile?.notes}
		<p class="note">{profile.notes}</p>
	{/if}

	{#if profile}
		<div class="row">
			<label class="field">
				<span>Sample rate, Hz</span>
				<input
					class="number"
					inputmode="numeric"
					value={profile.sample_rate}
					onchange={(event) => {
						const rate = numberFrom(event.currentTarget.value);
						if (rate && rate > 0) setup.editDevice({ sample_rate: rate });
					}}
				/>
			</label>
			<label class="field">
				<span>Max boost, dB</span>
				<input
					class="number"
					inputmode="decimal"
					placeholder="none"
					value={profile.max_boost ?? ''}
					onchange={(event) => setup.editDevice({ max_boost: numberFrom(event.currentTarget.value) ?? undefined })}
				/>
			</label>
		</div>

		<div class="checks">
			<label><input type="checkbox" checked={profile.preamp} onchange={(event) => setup.editDevice({ preamp: event.currentTarget.checked })} /> Has a preamp</label>
			<label><input type="checkbox" checked={profile.cuts_only} onchange={(event) => setup.editDevice({ cuts_only: event.currentTarget.checked })} /> Cuts only</label>
			<label title="Off keeps the order you drag them into">
				<input type="checkbox" checked={!profile.keep_order} onchange={(event) => setup.editDevice({ keep_order: !event.currentTarget.checked })} /> List filters by frequency
			</label>
		</div>

		<div class="field">
			<span>Types a filter can switch to in the table</span>
			<div class="checks inline">
				{#each SLOT_TYPES as type (type)}
					<label>
						<input type="checkbox" checked={profile.type_choices?.includes(type) ?? false} onchange={(event) => toggleType(type, event.currentTarget.checked)} />
						{SLOT_TYPE_LABELS[type]}
					</label>
				{/each}
			</div>
		</div>

		<div class="field">
			<span>Limits for every filter</span>
			{#if allSame}
				<SlotLimits slot={slots[0]} onchange={(slot) => setup.setEverySlot(slot)} />
			{:else}
				<p class="note">The filters have their own limits, like a shelf next to peaks. Edit one with its Limits button in the filter table, where "Use these limits for every filter" makes them all the same.</p>
			{/if}
		</div>
	{/if}

	<div class="files">
		<label class="upload">
			Upload a profile JSON
			<input type="file" accept=".json,application/json" onchange={(event) => [...(event.currentTarget.files ?? [])].forEach((file) => setup.uploadProfile(file))} />
		</label>
		{#if profile}<button onclick={download}>Save as JSON</button>{/if}
	</div>
</div>

<style>
	.device {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	/* Labels on top, so the controls in a row line up at the bottom. */
	.row {
		display: flex;
		gap: 10px;
		align-items: flex-end;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-secondary);
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.row select,
	.row input {
		height: 32px;
		box-sizing: border-box;
		font-size: 14px;
	}
	.count {
		width: 4.5em;
	}
	.number {
		width: 7em;
	}
	.checks {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.checks.inline {
		flex-direction: row;
		flex-wrap: wrap;
		gap: 4px 14px;
		color: var(--text);
		font-size: 13px;
	}
	.checks label {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.note {
		margin: 0;
		font-size: 12px;
		color: var(--muted);
	}
	.files {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		font-size: 12px;
	}
	.upload {
		position: relative;
		color: var(--after);
		cursor: pointer;
		text-decoration: underline;
	}
	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.files button {
		font-size: 12px;
		padding: 3px 8px;
	}
</style>
