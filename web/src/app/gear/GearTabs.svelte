<script lang="ts">
	// Your gear in the frame header, after the kinds: a tab for each piece, the rest in a menu
	// once there are more than fit, and the button that adds one. Picking a tab picks the gear,
	// and the picked one's tab opens its own menu.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import AddGearPopover from './AddGearPopover.svelte';
	import GearMenu from './GearMenu.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { GearItem } from '../../lib/gear.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { control, library, sources, onmeasure, oneq }: { control: GearControl; library: Library; sources: Sources; onmeasure: () => void; oneq: () => void } = $props();

	/** Tabs shown before the rest fold into a menu. */
	const MOST_SHOWN = 3;
	const MORE_WIDTH = 220;

	const gear = $derived(control.gear);
	/** The first few, with the picked one swapped in when it's further down. */
	const shown = $derived.by((): GearItem[] => {
		const first = gear.items.slice(0, MOST_SHOWN);
		const picked = gear.picked;
		if (picked && !first.includes(picked)) first[MOST_SHOWN - 1] = picked;
		return first;
	});
	const rest = $derived(gear.items.filter((item) => !shown.includes(item)));

	let pickedTab = $state<HTMLButtonElement | null>(null);
	let moreButton = $state<HTMLButtonElement | null>(null);
	let addButton = $state<HTMLButtonElement | null>(null);
	let menuOpen = $state(false);
	let moreOpen = $state(false);
	let addOpen = $state(false);
</script>

<div class="gear-tabs">
	<span class="divider"></span>
	{#each shown as item (item.id)}
		{#if item.id === gear.pickedId}
			<button bind:this={pickedTab} class="tab on" aria-expanded={menuOpen} title="{item.name}'s settings" onclick={() => (menuOpen = !menuOpen)}>
				<Icon name={MODE_WORDS[item.mode].icon} device size={18} />
				{item.name}
				<Icon name="chevronDown" size={12} />
			</button>
		{:else}
			<button class="tab" title="Pick your {item.name}" onclick={() => void control.pick(item.id)}>
				<Icon name={MODE_WORDS[item.mode].icon} device size={18} />
				{item.name}
			</button>
		{/if}
	{/each}
	{#if rest.length > 0}
		<button bind:this={moreButton} class="more" class:open={moreOpen} onclick={() => (moreOpen = !moreOpen)}>{rest.length} more <Icon name="chevronDown" size={12} /></button>
	{/if}
	<button bind:this={addButton} class="add" class:open={addOpen} class:labeled={gear.items.length === 0} aria-label="Add your gear" title="Add headphones, in-ears or speakers you have" onclick={() => (addOpen = !addOpen)}>
		<Icon name="plus" size={15} />
		{#if gear.items.length === 0}My gear{/if}
	</button>
</div>

<Popover bind:open={moreOpen} anchor={moreButton} side="below" label="More of your gear" width={MORE_WIDTH}>
	<div class="more-list">
		{#each rest as item (item.id)}
			<button
				class="more-row"
				onclick={() => {
					moreOpen = false;
					void control.pick(item.id);
				}}
			>
				<Icon name={MODE_WORDS[item.mode].icon} device size={16} />
				{item.name}
			</button>
		{/each}
	</div>
</Popover>

<AddGearPopover bind:open={addOpen} anchor={addButton} {control} {sources} {onmeasure} />
{#if gear.picked}
	<GearMenu bind:open={menuOpen} anchor={pickedTab} {control} {library} item={gear.picked} {oneq} />
{/if}

<style>
	.gear-tabs {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	.divider {
		width: 1px;
		height: 20px;
		margin: 0 10px 0 6px;
		background: var(--line-strong);
	}
	.tab {
		height: 32px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 9px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-off);
		font-size: 15px;
		font-weight: 500;
		white-space: nowrap;
	}
	.tab:hover {
		color: var(--text-quiet);
	}
	.on,
	.on:hover {
		color: var(--text-main);
		font-weight: 600;
	}
	.on :global(svg:first-child) {
		color: var(--accent);
	}
	.more,
	.add {
		height: 30px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-quiet);
		white-space: nowrap;
	}
	.add {
		width: 30px;
		justify-content: center;
		padding: 0;
	}
	.add.labeled {
		width: auto;
		gap: 6px;
		padding: 0 10px 0 8px;
	}
	.more:hover,
	.add:hover,
	.open {
		color: var(--text-main);
		background: var(--surface-picked);
	}
	.more-list {
		display: flex;
		flex-direction: column;
		margin: 0 -6px;
	}
	.more-row {
		height: 32px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-main);
		text-align: left;
	}
	.more-row:hover {
		background: var(--surface-hover);
	}
</style>
