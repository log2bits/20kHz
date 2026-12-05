<script lang="ts">
	// One variant in the gallery. Clicking its label picks it for its group.
	import type { Snippet } from 'svelte';
	import { picks } from './picks.svelte';

	let { group, id, name, onPage = false, children }: { group: string; id: string; name: string; onPage?: boolean; children: Snippet } = $props();

	const picked = $derived(picks.chosen[group] === id);
</script>

<div class="choice" class:picked>
	<button class="label" aria-pressed={picked} onclick={() => picks.choose(group, id)}>
		<span class="letter">{id}</span>
		<span class="name">{name}</span>
		<span class="state">{picked ? 'Picked' : 'Pick'}</span>
	</button>
	<div class="stage" class:on-page={onPage}>{@render children()}</div>
</div>

<style>
	.choice {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--grid);
		border-radius: 14px;
		overflow: hidden;
		min-width: 0;
	}
	.choice.picked {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.label {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border: none;
		border-bottom: 1px solid var(--grid);
		border-radius: 0;
		background: var(--panel);
		text-align: left;
	}
	.letter {
		font-weight: 700;
		color: var(--accent);
	}
	.name {
		flex: 1;
		color: var(--text-secondary);
	}
	.state {
		font-size: var(--text-small);
		color: var(--faint);
	}
	.picked .state {
		color: var(--accent);
	}
	.stage {
		flex: 1;
		padding: 16px;
		background: var(--card);
	}
	.stage.on-page {
		background: var(--background);
	}
</style>
