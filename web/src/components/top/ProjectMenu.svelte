<script lang="ts">
	// Whole-project actions. For now that's the examples, in dev builds only. Saving, opening and
	// sharing projects land here when they're built.
	import Panel from '../../ui/Panel.svelte';
	import Icon from '../../ui/Icon.svelte';
	import { EXAMPLES, type Example } from '../../lib/loading';
	import type { Sources } from '../../lib/sources.svelte';

	let { sources }: { sources: Sources } = $props();

	const showExamples = import.meta.env.DEV;
	let open = $state(false);
	let button = $state<HTMLButtonElement | null>(null);

	async function load(example: Example) {
		open = false;
		await sources.loadExample(example);
	}
</script>

{#if showExamples}
	<button bind:this={button} class="menu-button" onclick={() => (open = !open)} aria-expanded={open}>Project<Icon name="expand" size={12} /></button>
	<Panel floating transient title="Dev examples" bind:open anchor={button} width={260}>
		{#each EXAMPLES as example (example.label)}
			<button class="keep-case example" onclick={() => load(example)}>{example.label}</button>
		{/each}
	</Panel>
{/if}

<style>
	.menu-button {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.menu-button :global(svg) {
		rotate: -90deg;
		color: var(--faint);
	}
	.example {
		text-align: left;
	}
</style>
