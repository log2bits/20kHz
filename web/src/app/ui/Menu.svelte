<script lang="ts" module>
	export interface MenuItem {
		label: string;
		title?: string;
		disabled?: boolean;
		run: () => void;
	}
</script>

<script lang="ts">
	// A "..." button whose list of less used actions opens under it, drawn like the dropdowns.
	import Icon from './Icon.svelte';
	import { MARGIN } from './geometry';

	let { items, label }: { items: MenuItem[]; label: string } = $props();

	const GAP = MARGIN;
	const EDGE = MARGIN;
	const id = $props.id();

	let button = $state<HTMLButtonElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	let open = $state(false);

	/** Under the button, or over it when there's no room below, its right edge lined up with
	 *  the button's and kept inside the window. */
	function place() {
		if (!button || !list) return;
		const rect = button.getBoundingClientRect();
		list.style.left = `${Math.max(EDGE, rect.right - list.offsetWidth)}px`;
		const fitsBelow = rect.bottom + GAP + list.offsetHeight <= window.innerHeight - EDGE;
		list.style.top = `${fitsBelow ? rect.bottom + GAP : rect.top - GAP - list.offsetHeight}px`;
	}

	/** The toggle event comes a frame after the menu shows, so placing it there paints it once in
	 *  the wrong spot. An animation frame runs before that first paint. */
	function beforeToggled(event: ToggleEvent) {
		if (event.newState === 'open') requestAnimationFrame(place);
	}

	function toggled(event: ToggleEvent) {
		open = event.newState === 'open';
		if (!open) return;
		place();
		list?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
	}

	function run(item: MenuItem) {
		list?.hidePopover();
		item.run();
	}
</script>

<button bind:this={button} class="control quiet square" class:open aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} popovertarget="{id}-menu">
	<Icon name="more" size={16} />
</button>

<div bind:this={list} id="{id}-menu" class="menu panel floating tight" popover="auto" role="menu" onbeforetoggle={beforeToggled} ontoggle={toggled}>
	{#each items as item (item.label)}
		<button class="list-row" role="menuitem" title={item.title} disabled={item.disabled} onclick={() => run(item)}><span class="label">{item.label}</span></button>
	{/each}
</div>

<style>
	.open {
		color: var(--text-main);
		background: var(--surface-picked);
	}
	.menu {
		position: fixed;
		inset: auto;
		margin: 0;
	}
	.menu button:focus-visible {
		background: var(--surface-hover);
		outline: none;
	}
</style>
