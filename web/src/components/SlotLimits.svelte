<script lang="ts">
	import RangeInput from './RangeInput.svelte';
	import type { Slot } from '../lib/types';

	let { limits, onchange }: { limits: Slot; onchange: (next: Slot) => void } = $props();
</script>

<div class="limits">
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
		font-size: var(--text-detail);
	}
	/* Same columns as RangeInput, so the headings sit over the inputs. */
	.columns {
		display: grid;
		grid-template-columns: 2.6em 5.8em repeat(3, minmax(0, 1fr));
		gap: 4px;
		color: var(--muted);
		font-size: var(--text-small);
		margin-top: 2px;
	}
</style>
