<script lang="ts">
	// Draws the right-click menu where it was opened, kept inside the window, and closes on a
	// pick, Escape or a click anywhere else.
	import Icon from './Icon.svelte';
	import { contextMenu, type ContextItem } from './contextMenu.svelte';

	const EDGE = 8;

	let list = $state<HTMLElement | null>(null);

	$effect(() => {
		const at = contextMenu.at;
		if (!list) return;
		if (!at) {
			if (list.matches(':popover-open')) list.hidePopover();
			return;
		}
		list.showPopover();
		list.style.left = `${Math.max(EDGE, Math.min(at.x, window.innerWidth - EDGE - list.offsetWidth))}px`;
		list.style.top = `${Math.max(EDGE, Math.min(at.y, window.innerHeight - EDGE - list.offsetHeight))}px`;
		list.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
	});

	function run(item: ContextItem) {
		contextMenu.close();
		item.run();
	}
</script>

<div
	bind:this={list}
	class="context-menu"
	popover="auto"
	role="menu"
	tabindex="-1"
	ontoggle={(event) => event.newState === 'closed' && contextMenu.close()}
	oncontextmenu={(event) => event.preventDefault()}
>
	{#each contextMenu.groups as group, index (index)}
		{#if index > 0}<div class="divider" role="separator"></div>{/if}
		{#each group as item (item.label)}
			<button role="menuitem" class:danger={item.danger} disabled={item.disabled} onclick={() => run(item)}>
				<span class="check">{#if item.checked}<Icon name="check" size={13} />{/if}</span>
				{item.label}
			</button>
		{/each}
	{/each}
</div>

<style>
	.context-menu {
		position: fixed;
		inset: auto;
		margin: 0;
		min-width: 180px;
		padding: 4px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		color: var(--text-main);
		font-size: var(--size-body);
	}
	.context-menu:popover-open {
		display: flex;
		flex-direction: column;
	}
	button {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 10px 4px 4px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		text-align: left;
		white-space: nowrap;
	}
	button:hover:not(:disabled),
	button:focus-visible {
		background: var(--surface-picked);
		outline: none;
	}
	button:disabled {
		color: var(--text-off);
		cursor: default;
	}
	.danger {
		color: var(--warning-text);
	}
	.check {
		width: 16px;
		display: inline-grid;
		place-items: center;
		color: var(--accent);
	}
	.divider {
		height: 1px;
		margin: 4px 0;
		background: var(--line-soft);
	}
</style>
