<script lang="ts">
	import type { ValueRange } from '../lib/types';

	let { label, range, onchange }: { label: string; range: ValueRange; onchange: (next: ValueRange) => void } = $props();

	const isList = $derived(!Array.isArray(range));
	const bounds = $derived(Array.isArray(range) ? range : [0, 0]);
	const listText = $derived(Array.isArray(range) ? '' : range.values.join(', '));

	function numberOrNull(text: string): number | null {
		const value = Number(text);
		return text.trim() === '' || !Number.isFinite(value) ? null : value;
	}

	function setBound(index: 0 | 1 | 2, text: string) {
		const value = numberOrNull(text);
		const next = [...bounds.slice(0, 2), bounds[2] ?? 0];
		if (index < 2 && value === null) return;
		next[index] = value ?? 0;
		// A step of 0 or blank means any value in the range.
		onchange(next[2] > 0 ? next : next.slice(0, 2));
	}

	function setList(text: string) {
		const values = text
			.split(/[,\s]+/)
			.map(numberOrNull)
			.filter((value): value is number => value !== null);
		if (values.length > 0) onchange({ values });
	}

	function switchMode(toList: boolean) {
		if (toList) onchange({ values: Array.isArray(range) ? range.slice(0, 2) : range.values });
		else if (!Array.isArray(range)) onchange([Math.min(...range.values), Math.max(...range.values)]);
	}
</script>

<div class="range">
	<span class="label">{label}</span>
	<select class="mode" value={isList ? 'list' : 'range'} onchange={(event) => switchMode(event.currentTarget.value === 'list')} aria-label="{label} kind">
		<option value="range">Range</option>
		<option value="list">List</option>
	</select>
	{#if isList}
		<input class="values" value={listText} onchange={(event) => setList(event.currentTarget.value)} aria-label="{label} values" placeholder="31, 62, 125" />
	{:else}
		<input value={bounds[0]} inputmode="decimal" onchange={(event) => setBound(0, event.currentTarget.value)} aria-label="{label} minimum" title="Minimum" />
		<input value={bounds[1]} inputmode="decimal" onchange={(event) => setBound(1, event.currentTarget.value)} aria-label="{label} maximum" title="Maximum" />
		<input value={bounds[2] ?? ''} inputmode="decimal" placeholder="any" onchange={(event) => setBound(2, event.currentTarget.value)} aria-label="{label} step" title="Step, blank for any value" />
	{/if}
</div>

<style>
	.range {
		display: grid;
		grid-template-columns: 2.6em 5.8em repeat(3, minmax(0, 1fr));
		gap: 4px;
		align-items: center;
		font-size: var(--text-detail);
	}
	.label {
		color: var(--text-secondary);
	}
	select,
	input {
		font: inherit;
		padding: 3px 5px;
		min-width: 0;
		height: 26px;
		box-sizing: border-box;
	}
	.values {
		grid-column: 3 / -1;
	}
</style>
