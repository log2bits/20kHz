<script lang="ts">
	import SlotLimits from './SlotLimits.svelte';
	import { sameSlot, SLOT_TYPE_LABELS, SLOT_TYPES } from '../lib/profileEdit';
	import type { Setup } from '../lib/setup.svelte';
	import type { SlotType } from '../lib/types';

	let { setup }: { setup: Setup } = $props();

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
	{#if profile?.notes}
		<p class="note wide">{profile.notes}</p>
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
				<SlotLimits limits={slots[0]} onchange={(slot) => setup.setEverySlot(slot)} />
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
	/* Groups sit side by side in the wide panel under the graph and wrap when it's narrow. */
	.device {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: 12px 32px;
	}
	.wide {
		flex-basis: 100%;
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
	.row input {
		height: 32px;
		box-sizing: border-box;
		font-size: 14px;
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
