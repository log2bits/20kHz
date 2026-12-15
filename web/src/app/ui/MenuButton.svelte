<script lang="ts" generics="T extends string">
	// A floating button that shows what's picked and opens a short list to pick another, like a
	// pop-up button on macOS. It floats on the black graph, so it's level 1 with its lit edge.
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import type { DeviceIconName } from './icons';
	import type { Snippet } from 'svelte';

	interface Choice {
		value: T;
		label: string;
		hint?: string;
		icon?: DeviceIconName;
	}

	let {
		label,
		value,
		choices,
		onchange,
		prefix = '',
		width = 220,
		footer,
	}: {
		label: string;
		value: T;
		choices: Choice[];
		onchange: (value: T) => void;
		prefix?: string;
		width?: number;
		/** Settings that go with every choice, under the list after a line. */
		footer?: Snippet;
	} = $props();

	let button = $state<HTMLButtonElement | null>(null);
	let open = $state(false);
	const picked = $derived(choices.find((choice) => choice.value === value));
	const anyIcon = $derived(choices.some((choice) => choice.icon));
</script>

<button bind:this={button} class="control" class:open aria-haspopup="listbox" aria-expanded={open} aria-label="{label}: {picked?.label}" title={picked?.hint} onclick={() => (open = !open)}>
	{#if picked?.icon}<Icon name={picked.icon} device size={15} />{/if}
	{#if prefix}<span class="prefix">{prefix}</span>{/if}
	{picked?.label}
	<Icon name="chevronDown" size={12} />
</button>

<Popover bind:open anchor={button} side="below" {label} {width} closable={false}>
	<div class="stack" class:leads={anyIcon} role="listbox" aria-label={label}>
		{#each choices as choice (choice.value)}
			<button
				class="list-row"
				role="option"
				aria-selected={choice.value === value}
				class:picked={choice.value === value}
				title={choice.hint}
				onclick={() => {
					open = false;
					onchange(choice.value);
				}}
			>
				<!-- When any choice has an icon, every row keeps its place, so the words line up. -->
				{#if anyIcon}<span class="lead">{#if choice.icon}<Icon name={choice.icon} device size={15} />{/if}</span>{/if}
				<span class="text">{choice.label}</span>
			</button>
		{/each}
		{#if footer}
			<div class="divider foot"></div>
			{@render footer()}
		{/if}
	</div>
</Popover>

<style>
	.prefix {
		color: var(--text-quiet);
	}
	.list-row {
		align-items: flex-start;
	}
	.lead {
		width: 16px;
		flex: none;
		display: flex;
		margin-top: var(--pill-inset);
		color: var(--text-quiet);
	}
	.text {
		min-width: 0;
	}
	/* A row under the choices, like a switch, starts its words where theirs start, past the lead. */
	.leads > :global(.foot ~ .list-row) {
		padding-left: calc(var(--inset) + var(--indent) + var(--icon-gap));
	}
	.foot {
		margin: var(--gap) var(--inset);
	}
</style>
