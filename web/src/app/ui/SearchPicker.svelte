<script lang="ts" module>
	import type { DeviceIconName } from './icons';

	export interface PickerChoice {
		value: string;
		label: string;
		hint?: string;
		icon?: DeviceIconName;
		disabled?: boolean;
	}
	export interface PickerGroup {
		group: string;
		choices: PickerChoice[];
	}
	/** Rows under the list that do something rather than pick, like adding a file. */
	export interface PickerAction {
		label: string;
		icon: 'upload' | 'microphone' | 'plus' | 'search';
		run: () => void;
	}
</script>

<script lang="ts">
	// A field that shows what's picked and opens a search over everything it could pick: the
	// short lists first, and as you type, what `find` turns up, such as the whole database.
	// Arrow keys move through the rows, Enter picks, and Escape closes. With `browse`, what `find`
	// turns up for nothing typed shows too, so the list shows it searches the database. Long lists
	// draw a page of rows at a time, and more as they scroll.
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import { searchText } from '../../lib/searchText';

	let {
		label,
		value,
		placeholder,
		groups,
		find,
		browse = false,
		actions = [],
		onpick,
		width = 300,
	}: {
		label: string;
		value: string | null;
		/** What the field says with nothing picked. */
		placeholder: string;
		groups: PickerGroup[];
		/** More groups for a typed search, beyond the short lists. */
		find?: (text: string) => PickerGroup[];
		/** Lists `find`'s groups for nothing typed too, under the short lists. */
		browse?: boolean;
		actions?: PickerAction[];
		onpick: (value: string) => void;
		width?: number;
	} = $props();

	const PAGE_ROWS = 60;

	let button = $state<HTMLButtonElement | null>(null);
	let input = $state<HTMLInputElement | null>(null);
	let open = $state(false);
	let query = $state('');
	let active = $state(0);

	const picked = $derived(groups.flatMap((group) => group.choices).find((choice) => choice.value === value));
	const text = $derived(searchText(query).trim());
	/** How many rows are drawn, a page more each time the list scrolls near its end. */
	let drawnRows = $state(PAGE_ROWS);
	const found = $derived.by((): PickerGroup[] => {
		if (text === '') return [...groups, ...(browse && open ? (find?.('') ?? []) : [])].filter((group) => group.choices.length > 0);
		const matches = (choice: PickerChoice) => searchText(choice.label).includes(text);
		const own = groups.map((group) => ({ group: group.group, choices: group.choices.filter(matches) }));
		return [...own, ...(find?.(text) ?? [])].filter((group) => group.choices.length > 0);
	});
	const shown = $derived.by((): PickerGroup[] => {
		let left = drawnRows;
		const out: PickerGroup[] = [];
		for (const group of found) {
			if (left <= 0) break;
			out.push({ group: group.group, choices: group.choices.slice(0, left) });
			left -= group.choices.length;
		}
		return out;
	});

	function moreOnScroll(event: Event & { currentTarget: HTMLElement }) {
		const list = event.currentTarget;
		if (list.scrollTop + list.clientHeight > list.scrollHeight - list.clientHeight) drawnRows += PAGE_ROWS;
	}
	const rows = $derived(shown.flatMap((group) => group.choices).filter((choice) => !choice.disabled));

	$effect(() => {
		if (!open) return;
		query = '';
		active = 0;
		drawnRows = PAGE_ROWS;
		queueMicrotask(() => input?.focus());
	});
	$effect(() => {
		void text;
		active = 0;
		drawnRows = PAGE_ROWS;
	});

	function pick(choice: PickerChoice) {
		open = false;
		onpick(choice.value);
	}

	function key(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = Math.max(0, Math.min(rows.length - 1, active + step));
			document.getElementById(`picker-row-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter' && rows[active]) {
			event.preventDefault();
			pick(rows[active]);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			open = false;
		}
	}
</script>

<button bind:this={button} class="picker control" class:open aria-haspopup="listbox" aria-expanded={open} aria-label="{label}: {picked?.label ?? placeholder}" onclick={() => (open = !open)}>
	{#if picked?.icon}<Icon name={picked.icon} device size={16} />{/if}
	<span class="picked" class:empty={!picked}>{picked?.label ?? placeholder}</span>
	<Icon name="chevronDown" size={12} />
</button>

<Popover bind:open anchor={button} side="below" {label} {width} closable={false}>
	<div class="stack">
		<label class="search field-box">
			<Icon name="search" size={14} />
			<input bind:this={input} bind:value={query} placeholder="Search" aria-label="Search for {label.toLowerCase()}" spellcheck="false" autocomplete="off" onkeydown={key} />
		</label>
		<div class="list stack" role="listbox" aria-label={label} onscroll={moreOnScroll}>
			{#each shown as group (group.group)}
				<p class="caption-row">{group.group}</p>
				{#each group.choices as choice (choice.value)}
					{@const index = rows.indexOf(choice)}
					<button
						id="picker-row-{index}"
						class="list-row"
						role="option"
						aria-selected={choice.value === value}
						class:picked={choice.value === value}
						class:hovered={index === active && index >= 0}
						disabled={choice.disabled}
						title={choice.hint}
						onpointermove={() => (active = index)}
						onclick={() => pick(choice)}
					>
						{#if choice.icon}<Icon name={choice.icon} device size={16} />{/if}
						<span class="label">{choice.label}</span>
						{#if choice.value === value}<span class="end"><Icon name="check" size={14} /></span>{/if}
					</button>
				{/each}
			{:else}
				<p class="note">Nothing matches "{query.trim()}".</p>
			{/each}
		</div>
		{#if actions.length > 0}
			<div class="divider"></div>
			{#each actions as action (action.label)}
				<button
					class="list-row"
					onclick={() => {
						open = false;
						action.run();
					}}
				>
					<Icon name={action.icon} size={14} /><span class="label">{action.label}</span>
				</button>
			{/each}
		{/if}
	</div>
</Popover>

<style>
	.picker {
		width: 100%;
		display: flex;
		text-align: left;
	}
	.picked {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.empty {
		color: var(--text-quiet);
	}
	.picker :global(svg) {
		flex: none;
		color: var(--text-quiet);
	}
	.search {
		display: flex;
		color: var(--text-quiet);
		cursor: text;
	}
	.search:focus-within {
		box-shadow: var(--edge-focus);
	}
	.search input {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: 0;
		outline: 0;
		background: none;
		color: var(--text-main);
	}
	.list {
		max-height: 320px;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	.caption-row {
		margin: 0;
	}
	.note {
		margin: 0;
	}
	.list-row :global(svg) {
		flex: none;
		color: var(--text-quiet);
	}
</style>
