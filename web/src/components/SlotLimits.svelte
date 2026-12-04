<script lang="ts">
	import RangeInput from './RangeInput.svelte';
	import { SLOT_TYPE_LABELS, SLOT_TYPES } from '../lib/profileEdit';
	import type { Slot, SlotType } from '../lib/types';

	let { limits, onchange }: { limits: Slot; onchange: (next: Slot) => void } = $props();
</script>

<div class="limits">
	<label class="type">
		<span>Type</span>
		<select value={limits.type} onchange={(event) => onchange({ ...limits, type: event.currentTarget.value as SlotType })}>
			{#each SLOT_TYPES as type (type)}
				<option value={type}>{SLOT_TYPE_LABELS[type]}</option>
			{/each}
		</select>
	</label>
	<div class="columns" aria-hidden="true"><span></span><span></span><span>min</span><span>max</span><span>step</span></div>
	<RangeInput label="Hz" range={limits.fc} onchange={(fc) => onchange({ ...limits, fc })} />
	<RangeInput label="dB" range={limits.gain} onchange={(gain) => onchange({ ...limits, gain })} />
	<RangeInput label="Q" range={limits.q} onchange={(q) => onchange({ ...limits, q })} />
</div>

<style>
	.limits {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
	}
	.type {
		display: grid;
		grid-template-columns: 2.6em minmax(0, 12em);
		gap: 4px;
		align-items: center;
		color: var(--text-secondary);
	}
	.type select {
		font: inherit;
		padding: 3px 4px;
		height: 26px;
	}
	/* Same columns as RangeInput, so the headings sit over the inputs. */
	.columns {
		display: grid;
		grid-template-columns: 2.6em 5.8em repeat(3, minmax(0, 1fr));
		gap: 4px;
		color: var(--muted);
		font-size: 11px;
		margin-top: 2px;
	}
</style>
