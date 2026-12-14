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

<button bind:this={button} class="control quiet square" class:open aria-label="Output" title="Plays through {pickedLabel}" onclick={() => (open = !open)}>
	<Icon name="speakers" device size={16} />
</button>

<Popover bind:open anchor={button} side="right-up" width={PANEL_WIDTH} label="Output" title="Plays through">
	{#if player.canPickOutput}
		<div class="stack" role="listbox" aria-label="Outputs">
			{#each choices as choice (choice.id)}
				{@const on = choice.id === player.outputId}
				<button class="list-row" class:picked={on} role="option" aria-selected={on} onclick={() => pick(choice.id)}>
					<span class="label">{choice.label}</span>
					{#if on}<span class="end"><Icon name="check" size={14} /></span>{/if}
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
</style>
