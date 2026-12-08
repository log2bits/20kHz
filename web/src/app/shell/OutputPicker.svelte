<script lang="ts">
	// Where the sound goes, from the speaker button in the player dock. Chrome and Edge can send
	// it to a chosen output. Other browsers only play through the system's default, and say so.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { player }: { player: Player } = $props();

	const DEFAULT_OUTPUT = '';
	const PANEL_WIDTH = 240;

	let button = $state<HTMLButtonElement | null>(null);
	let open = $state(false);

	const choices = $derived([{ id: DEFAULT_OUTPUT, label: 'Default output' }, ...player.outputs]);
	const pickedLabel = $derived(choices.find((choice) => choice.id === player.outputId)?.label ?? 'Default output');

	function pick(id: string) {
		void player.chooseOutput(id);
		open = false;
	}
</script>

<button bind:this={button} class="bare-icon" class:open aria-label="Output" title="Plays through {pickedLabel}" onclick={() => (open = !open)}>
	<Icon name="speakers" device size={16} />
</button>

<Popover bind:open anchor={button} side="right-up" width={PANEL_WIDTH} label="Output">
	<div class="title">Plays through</div>
	{#if player.canPickOutput}
		<div class="list" role="listbox" aria-label="Outputs">
			{#each choices as choice (choice.id)}
				{@const on = choice.id === player.outputId}
				<button class="choice" class:on role="option" aria-selected={on} onclick={() => pick(choice.id)}>
					<span class="name">{choice.label}</span>
					{#if on}<Icon name="check" size={13} />{/if}
				</button>
			{/each}
		</div>
	{:else}
		<p class="note">This browser plays through the system's default output. Chrome and Edge can pick another one.</p>
	{/if}
</Popover>

<style>
	.open {
		color: var(--text-main);
	}
	.list {
		margin: 4px -8px 0;
	}
	.choice {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-main);
		font: inherit;
		text-align: left;
	}
	.choice:hover {
		background: var(--surface-hover);
	}
	.choice.on {
		color: var(--accent);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note {
		margin: 4px 0 0;
	}
</style>
