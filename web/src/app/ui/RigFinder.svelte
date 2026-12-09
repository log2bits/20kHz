<script lang="ts">
	// Finds a rig by any name people call it, and picks the DF that rig takes, for someone who
	// knows their rig and not its DF. Lists every rig of the kind until something is typed.
	import type { BuiltinDiffuseField, RigName } from '../../lib/core';
	import type { ProductCategory } from '../../lib/database.svelte';
	import { ownRigs } from '../../lib/fingerprint';

	let {
		category,
		fields,
		rigs,
		dfName,
		onpick,
		oncancel,
	}: { category: ProductCategory; fields: BuiltinDiffuseField[]; rigs: RigName[]; dfName: (df: string) => string; onpick: (df: string) => void; oncancel: () => void } = $props();

	let query = $state('');
	const rigDfs = $derived(fields.flatMap((field) => ownRigs(field, category).flatMap((id) => rigs.filter((rig) => rig.id === id).map((rig) => ({ rig, df: field.id })))));
	const shown = $derived.by(() => {
		const words = query.trim().toLowerCase();
		return rigDfs.filter(({ rig }) => !words || [rig.name, rig.short, ...rig.also_called].some((name) => name.toLowerCase().includes(words)));
	});

	/** Takes focus once the menu that opened it lets go. */
	function focusSoon(input: HTMLInputElement) {
		setTimeout(() => input.focus());
	}
</script>

<div class="finder">
	<input
		class="field-box"
		type="search"
		placeholder="Your rig, like 711 or 5128"
		aria-label="Find your rig"
		bind:value={query}
		use:focusSoon
		onkeydown={(event) => {
			if (event.key === 'Escape') {
				event.stopPropagation();
				event.preventDefault();
				oncancel();
			}
			if (event.key === 'Enter' && shown[0]) onpick(shown[0].df);
		}}
	/>
	<div class="results">
		{#each shown as { rig, df } (rig.id)}
			<button class="result" onclick={() => onpick(df)}>
				<span class="rig">{rig.name}</span>
				<span class="takes">takes {dfName(df)}</span>
			</button>
		{:else}
			<p class="none">No DF lists a rig by that name, so the app has no DF made for it yet.</p>
		{/each}
	</div>
	<button class="text-button cancel" onclick={oncancel}>Cancel</button>
</div>

<style>
	.finder {
		margin: 4px 0 0 84px;
	}
	input {
		width: 100%;
		box-sizing: border-box;
		font: inherit;
	}
	.results {
		display: flex;
		flex-direction: column;
		max-height: 200px;
		margin: 4px -6px 0;
		overflow-y: auto;
	}
	.result {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 4px 6px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-main);
		text-align: left;
	}
	.result:hover {
		background: var(--surface-hover);
	}
	.takes,
	.none {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.none {
		margin: 4px 0;
	}
	.cancel {
		margin-left: -8px;
	}
</style>
