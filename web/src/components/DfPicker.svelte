<script lang="ts">
	import CurveFileInput from './CurveFileInput.svelte';
	import { CUSTOM_COMPENSATION, type CurveSlot, type Setup } from '../lib/setup.svelte';

	let {
		setup,
		label,
		value,
		first,
		uploadSlot,
		onchoose,
	}: {
		setup: Setup;
		label: string;
		value: string;
		/** The menu's first entry, like "None" or "Same rig as the measurement". */
		first: { id: string; label: string };
		uploadSlot: CurveSlot;
		onchoose: (id: string) => void;
	} = $props();

	const note = $derived(setup.compensations.find((compensation) => compensation.id === value)?.note);
</script>

<label class="field">
	<span>{label}</span>
	<select {value} onchange={(event) => onchoose(event.currentTarget.value)}>
		<option value={first.id}>{first.label}</option>
		{#each setup.compensations as compensation (compensation.id)}
			<option value={compensation.id}>{compensation.name}</option>
		{/each}
		<option value={CUSTOM_COMPENSATION}>Upload a DF curve</option>
	</select>
</label>
{#if note}<p class="note">{note}</p>{/if}
{#if value === CUSTOM_COMPENSATION}
	<CurveFileInput {setup} slot={uploadSlot} label="DF curve" />
{/if}

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	select {
		max-width: 100%;
	}
	.note {
		margin: 0;
		font-size: 12px;
		color: var(--text-secondary);
	}
</style>
