<script lang="ts">
	import NumberField from './NumberField.svelte';
	import SelectField from './SelectField.svelte';
	import Segmented from './Segmented.svelte';
	import SpecFields from './SpecFields.svelte';
	import TextField from './TextField.svelte';
	import Toggle from './Toggle.svelte';
	import type { FieldSpec } from './spec';

	let { fields }: { fields: FieldSpec[] } = $props();
</script>

{#each fields as field, index (index)}
	{#if !field.hidden?.()}
		{#if field.kind === 'number'}
			<NumberField label={field.label} title={field.title} value={field.value()} unit={field.unit} placeholder={field.placeholder} disabled={field.disabled?.()} invalid={field.invalid?.()} onchange={field.set} />
		{:else if field.kind === 'select'}
			<SelectField label={field.label} title={field.title} value={field.value()} choices={field.choices()} onchange={field.set} />
		{:else if field.kind === 'segmented'}
			<Segmented label={field.label} value={field.value()} choices={field.choices} stretch={field.stretch} onchange={field.set} />
		{:else if field.kind === 'toggle'}
			<Toggle pressed={field.value()} title={field.title} onchange={field.set}>{field.label}</Toggle>
		{:else if field.kind === 'text'}
			<TextField label={field.label} value={field.value()} placeholder={field.placeholder} mono={field.mono} onchange={field.set} />
		{:else if field.kind === 'row'}
			<div class="row" style:--columns={field.fields.length}><SpecFields fields={field.fields} /></div>
		{:else if field.kind === 'note'}
			<p class="note" class:danger={field.tone === 'danger'}>{field.text()}</p>
		{/if}
	{/if}
{/each}

<style>
	.row {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
		gap: var(--space-inline);
	}
	.note {
		padding: 0 var(--pad);
		color: var(--muted);
		line-height: var(--text-line);
	}
	.note.danger {
		color: var(--danger);
		font-size: var(--text-small);
		line-height: var(--text-small-line);
	}
</style>
