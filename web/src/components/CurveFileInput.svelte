<script lang="ts">
	import type { CurveSlot, Setup } from '../lib/setup.svelte';

	let { setup, slot, label, multiple = false }: { setup: Setup; slot: CurveSlot; label: string; multiple?: boolean } = $props();

	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';
	const loaded = $derived(setup.loaded[slot]);

	function load(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		setup.loadFiles(slot, files);
	}
</script>

<div class="field">
	<label>
		<span>{label}</span>
		<input type="file" accept={CURVE_FILES} {multiple} onchange={load} />
	</label>
	{#if loaded}
		<div class="note">
			<strong>{loaded.curve.meta.name}</strong>: {loaded.note}
			{#each loaded.warnings as warning, i (i)}<div class="warning">{warning}</div>{/each}
		</div>
	{/if}
</div>

<style>
	.field,
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	input {
		max-width: 100%;
		font-size: 12px;
	}
	.note {
		font-size: 12px;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}
	.warning {
		color: var(--series-2);
	}
</style>
