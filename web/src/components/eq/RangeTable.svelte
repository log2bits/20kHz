<script lang="ts">
	// Frequency, gain and Q limits, one row each, under MIN, MAX and STEP headings.
	import RangeFields from './RangeFields.svelte';
	import type { Slot, ValueRange } from '../../lib/types';

	type RangeField = 'fc' | 'gain' | 'q';

	let { rangeOf, onchange }: { rangeOf: (field: RangeField) => ValueRange; onchange: (field: RangeField, range: ValueRange) => void } = $props();

	const ROWS: { field: keyof Pick<Slot, RangeField>; label: string }[] = [
		{ field: 'fc', label: 'Freq' },
		{ field: 'gain', label: 'Gain' },
		{ field: 'q', label: 'Q' },
	];
</script>

<div class="range-table">
	<span></span><span></span>
	<span class="caps heading">Min</span><span class="caps heading">Max</span><span class="caps heading">Step</span>
	{#each ROWS as { field, label } (field)}
		<RangeFields {label} range={rangeOf(field)} onchange={(range) => onchange(field, range)} />
	{/each}
</div>

<style>
	.range-table {
		display: grid;
		grid-template-columns: auto 76px repeat(3, minmax(0, 1fr));
		align-items: baseline;
		gap: var(--space-stack) var(--space-inline);
	}
	.heading {
		padding-right: var(--pad);
		color: var(--faint);
		text-align: right;
	}
</style>
