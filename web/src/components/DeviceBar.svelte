<script lang="ts">
	import { slotsOf } from '../lib/profileEdit';
	import { FILTER_MIXES, VOLUME_LABELS, type AppVolume } from '../lib/request';
	import { CUSTOM_PROFILE, type Setup } from '../lib/setup.svelte';
	import type { Studio } from '../lib/studio.svelte';
	import type { DeviceProfile, SlotType, TypeLimits } from '../lib/types';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();

	/** What each mode does, with and without a preamp. */
	const VOLUME_HINTS: Record<AppVolume, { preamp: string; none: string }> = {
		avoid_clipping: {
			preamp: "The preamp takes the EQ's highest point down to 0 dB.",
			none: 'No preamp, so the filters only cut.',
		},
		keep_volume: {
			preamp: 'The preamp makes up what the filters add or take away.',
			none: 'No preamp, so the filters are fitted to average 0 dB.',
		},
	};

	const MAX_FILTERS = 31;
	/** A graphic EQ's every band has one frequency it can't leave. */
	const isFixedBands = (candidate: DeviceProfile) => slotsOf(candidate).every((slot) => !Array.isArray(slot.fc) && slot.fc.values.length === 1);
	const PROFILE_GROUPS = [
		{ label: 'Parametric', matches: (candidate: DeviceProfile) => !isFixedBands(candidate) },
		{ label: 'Fixed bands (graphic EQ)', matches: isFixedBands },
	];

	const profile = $derived(setup.profile);
	const report = $derived(studio.report);
	const volume = $derived(studio.inputs.volume);
	const hint = $derived(profile ? VOLUME_HINTS[volume][profile.preamp ? 'preamp' : 'none'] : '');

	const CUSTOM_MIX = 'custom';
	const TYPE_LIMIT_FIELDS: { type: SlotType; label: string }[] = [
		{ type: 'peak', label: 'Peaks' },
		{ type: 'low_shelf', label: 'Low shelves' },
		{ type: 'high_shelf', label: 'High shelves' },
	];
	const typeLimits = $derived(studio.inputs.typeLimits);
	const picksTypes = $derived((profile?.type_choices?.length ?? 0) > 0);
	const sameLimits = (a: Required<TypeLimits>, b: Required<TypeLimits>) => TYPE_LIMIT_FIELDS.every(({ type }) => a[type] === b[type]);
	/** Custom stays open once picked, even when its numbers happen to match a preset. */
	let customPicked = $state(false);
	const mixChoice = $derived.by(() => {
		const index = FILTER_MIXES.findIndex((mix) => sameLimits(mix.limits, typeLimits));
		return customPicked || index < 0 ? CUSTOM_MIX : String(index);
	});

	function chooseMix(value: string) {
		customPicked = value === CUSTOM_MIX;
		if (!customPicked) studio.update({ typeLimits: { ...FILTER_MIXES[Number(value)].limits } });
	}

	/** Empty means no limit. */
	function setTypeLimit(type: SlotType, text: string) {
		const value = text.trim() === '' ? null : Math.max(0, Math.floor(Number(text)));
		if (value !== null && !Number.isFinite(value)) return;
		studio.update({ typeLimits: { ...typeLimits, [type]: value } });
	}

	function decibels(value: number | undefined): string {
		if (value === undefined) return '-';
		const rounded = Math.round(value * 10) / 10;
		return `${rounded > 0 ? '+' : ''}${rounded === 0 ? '0.0' : rounded.toFixed(1)} dB`;
	}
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
		<label class="field" title="The solver uses as few as it needs, up to this many">
			<span>Most filters</span>
			<input class="count" type="number" min="0" max={MAX_FILTERS} value={setup.slots.length} onchange={(event) => setup.setFilterCount(Number(event.currentTarget.value))} />
		</label>
		{#if picksTypes}
			<label class="field">
				<span>Filter types</span>
				<select class="mix" value={mixChoice} onchange={(event) => chooseMix(event.currentTarget.value)}>
					{#each FILTER_MIXES as mix, index (mix.label)}
						<option value={String(index)}>{mix.label}</option>
					{/each}
					<option value={CUSTOM_MIX}>Custom</option>
				</select>
			</label>
			{#if mixChoice === CUSTOM_MIX}
				{#each TYPE_LIMIT_FIELDS as field (field.type)}
					<label class="field">
						<span>{field.label}</span>
						<input
							class="count"
							type="number"
							min="0"
							placeholder="any"
							value={typeLimits[field.type] ?? ''}
							onchange={(event) => setTypeLimit(field.type, event.currentTarget.value)}
						/>
					</label>
				{/each}
			{/if}
		{/if}
		<label class="field">
			<span>Volume</span>
			<select class="volume" value={volume} title={hint} onchange={(event) => studio.update({ volume: event.currentTarget.value as AppVolume })}>
				{#each Object.entries(VOLUME_LABELS) as [mode, label] (mode)}
					<option value={mode}>{label}</option>
				{/each}
			</select>
		</label>
		<div class="checks">
			<label><input type="checkbox" checked={profile.preamp} onchange={(event) => setup.editDevice({ preamp: event.currentTarget.checked })} /> Has a preamp</label>
			<label title="Off keeps the order you drag them into">
				<input type="checkbox" checked={!profile.keep_order} onchange={(event) => setup.editDevice({ keep_order: !event.currentTarget.checked })} /> List by frequency
			</label>
		</div>
		<div class="readouts" aria-live="polite">
			{#if profile.preamp}
				<div class="readout"><span>Preamp</span><strong>{decibels(report?.preamp)}</strong></div>
			{/if}
			<div class="readout" title="The EQ's average change in loudness, with the preamp, weighted the way hearing spreads over frequency">
				<span>Volume change</span><strong>{decibels(report?.volume_change_db)}</strong>
			</div>
		</div>
		<p class="hint">{hint}</p>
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
	.volume,
	.mix {
		width: auto;
	}
	.readouts {
		display: flex;
		gap: 14px;
		padding-bottom: 4px;
	}
	.readout {
		display: flex;
		flex-direction: column;
		gap: 1px;
		font-size: 11.5px;
		color: var(--text-secondary);
	}
	.readout strong {
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 500;
		color: var(--text);
	}
	.hint {
		flex-basis: 100%;
		margin: -2px 0 0;
		font-size: 12px;
		color: var(--muted);
	}
	.checks label {
		display: flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}
</style>
