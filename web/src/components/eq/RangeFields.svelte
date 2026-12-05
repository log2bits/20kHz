<script lang="ts">
	// The values one setting of a filter can take: a range with an optional step, or a list.
	// Sits in a RangeTable, which heads its columns.
	import NumberField from '../../ui/NumberField.svelte';
	import SelectField from '../../ui/SelectField.svelte';
	import TextField from '../../ui/TextField.svelte';
	import { numberList, numberOrNull } from '../../lib/numberText';
	import type { ValueRange } from '../../lib/types';

	let { label, range, onchange }: { label: string; range: ValueRange; onchange: (next: ValueRange) => void } = $props();

	const KIND_CHOICES = [
		{ value: 'range', label: 'Range' },
		{ value: 'list', label: 'List' },
	];

	const isList = $derived(!Array.isArray(range));
	const bounds = $derived(Array.isArray(range) ? range : [0, 0]);

	function setBound(index: 0 | 1 | 2, text: string) {
		const value = numberOrNull(text);
		if (index < 2 && value === null) return;
		const next = [bounds[0], bounds[1], bounds[2] ?? 0];
		next[index] = value ?? 0;
		// A step of 0 or blank means any value in the range.
		onchange(next[2] > 0 ? next : next.slice(0, 2));
	}

	function setList(text: string) {
		const values = numberList(text);
		if (values.length > 0) onchange({ values });
	}

	function switchKind(kind: string) {
		if (kind === 'list') onchange({ values: Array.isArray(range) ? range.slice(0, 2) : range.values });
		else if (!Array.isArray(range)) onchange([Math.min(...range.values), Math.max(...range.values)]);
	}
</script>

<span class="caps label">{label}</span>
<SelectField value={isList ? 'list' : 'range'} choices={KIND_CHOICES} ariaLabel="{label} kind" onchange={switchKind} />
{#if Array.isArray(range)}
	<NumberField value={bounds[0]} ariaLabel="{label} minimum" onchange={(text) => setBound(0, text)} />
	<NumberField value={bounds[1]} ariaLabel="{label} maximum" onchange={(text) => setBound(1, text)} />
	<NumberField value={bounds[2] ?? ''} placeholder="any" ariaLabel="{label} step" title="Blank for any value" onchange={(text) => setBound(2, text)} />
{:else}
	<div class="values"><TextField value={range.values.join(', ')} placeholder="31, 62, 125" ariaLabel="{label} values" onchange={setList} /></div>
{/if}

<style>
	.label {
		padding-left: var(--pad);
		color: var(--faint);
	}
	.values {
		grid-column: span 3;
		display: grid;
	}
</style>
