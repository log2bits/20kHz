<script lang="ts" module>
	export interface Choice {
		value: string;
		label: string;
		disabled?: boolean;
	}
	export interface ChoiceGroup {
		group: string;
		choices: Choice[];
	}
</script>

<script lang="ts">
	// A dropdown drawn by the app rather than the browser, so it looks the same everywhere. A
	// native select's list is the system's own in most browsers and can't be styled. The list
	// opens in the top layer under the box and works from the keyboard like a select.
	import InlineField from './InlineField.svelte';

	let {
		label,
		value,
		choices,
		title,
		ariaLabel = label,
		onchange,
	}: {
		label?: string;
		value: string | number;
		choices: (Choice | ChoiceGroup)[];
		title?: string;
		ariaLabel?: string;
		onchange: (value: string) => void;
	} = $props();

	/** Space between the box and its list, and the least room the list keeps from the window's edge. */
	const LIST_GAP = 4;
	const EDGE = 8;
	/** The list scrolls past this height. */
	const LIST_MAX_HEIGHT = 280;
	/** Typed letters within this long of each other search together, like "lo" for Logitech. */
	const TYPEAHEAD_MS = 600;
	const id = $props.id();

	let button = $state<HTMLButtonElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	let open = $state(false);
	let active = $state(-1);
	let typed = '';
	let typedAt = 0;

	const options = $derived(choices.flatMap((entry) => ('group' in entry ? entry.choices : [entry])));
	const picked = $derived(options.find((option) => option.value === String(value)));
	const optionId = (index: number) => `${id}-option-${index}`;
	const enabledIndexes = $derived(options.flatMap((option, index) => (option.disabled ? [] : [index])));

	function place() {
		const box = button?.closest('.inline-field') ?? button;
		if (!box || !list) return;
		const rect = box.getBoundingClientRect();
		const roomBelow = window.innerHeight - rect.bottom - LIST_GAP - EDGE;
		const roomAbove = rect.top - LIST_GAP - EDGE;
		const above = list.offsetHeight > roomBelow && roomAbove > roomBelow;
		list.style.minWidth = `${rect.width}px`;
		list.style.maxHeight = `${Math.min(LIST_MAX_HEIGHT, above ? roomAbove : roomBelow)}px`;
		list.style.left = `${Math.max(EDGE, Math.min(rect.left, window.innerWidth - list.offsetWidth - EDGE))}px`;
		list.style.top = `${above ? rect.top - LIST_GAP - list.offsetHeight : rect.bottom + LIST_GAP}px`;
	}

	function show() {
		if (!open) list?.showPopover({ source: button ?? undefined });
	}

	function hide(refocus = true) {
		if (!list || !open) return;
		list.hidePopover();
		if (refocus) button?.focus();
	}

	/** Tracks the list opening and closing, however it happens: its button, the keys or a click
	 *  outside. The button is the list's invoker, so a click on it isn't a click outside. */
	function toggled(event: ToggleEvent) {
		open = event.newState === 'open';
		if (!open) return;
		active = picked ? options.indexOf(picked) : -1;
		place();
		list?.focus();
		scrollToActive();
	}

	function choose(index: number) {
		const option = options[index];
		if (!option || option.disabled) return;
		hide();
		if (option.value !== String(value)) onchange(option.value);
	}

	function scrollToActive() {
		if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
	}

	/** Moves to the next enabled option in a direction, staying at the ends. */
	function step(direction: 1 | -1) {
		const position = enabledIndexes.indexOf(active);
		const next = position === -1 ? (direction === 1 ? 0 : enabledIndexes.length - 1) : position + direction;
		active = enabledIndexes[Math.max(0, Math.min(enabledIndexes.length - 1, next))] ?? -1;
		scrollToActive();
	}

	/** Jumps to the first enabled option starting with what was just typed. */
	function typeahead(letter: string) {
		const now = performance.now();
		typed = now - typedAt < TYPEAHEAD_MS ? typed + letter : letter;
		typedAt = now;
		const match = enabledIndexes.find((index) => options[index].label.toLowerCase().startsWith(typed.toLowerCase()));
		if (match !== undefined) {
			active = match;
			scrollToActive();
		}
	}

	/** Enter and space click the button, which opens the list. The arrows open it too. */
	function buttonKey(event: KeyboardEvent) {
		if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
			event.preventDefault();
			show();
		}
	}

	function listKey(event: KeyboardEvent) {
		const keys: Record<string, () => void> = {
			ArrowDown: () => step(1),
			ArrowUp: () => step(-1),
			Home: () => ((active = -1), step(1)),
			End: () => ((active = -1), step(-1)),
			Enter: () => choose(active),
			' ': () => choose(active),
			Escape: () => hide(),
			Tab: () => hide(),
		};
		const action = keys[event.key];
		if (action) {
			// Tab still moves focus on, after the list closes.
			if (event.key !== 'Tab') event.preventDefault();
			// Escape closes only the list, not the panel around it.
			event.stopPropagation();
			action();
		} else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			typeahead(event.key);
		}
	}

	/** Scrolling or resizing the page would leave the list behind, so it closes. Its own
	 *  scrolling doesn't count. */
	function closeOnMove(event: Event) {
		if (open && event.target !== list) hide(false);
	}
</script>

<svelte:window onresize={closeOnMove} onscrollcapture={closeOnMove} />

{#snippet option(choice: Choice, index: number)}
	<!-- The list has focus and handles the keys, pointing at the active option. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
	<div
		id={optionId(index)}
		class="option"
		class:active={index === active}
		role="option"
		aria-selected={choice.value === String(value)}
		aria-disabled={choice.disabled}
		onclick={() => choose(index)}
		onpointermove={() => !choice.disabled && (active = index)}
	>
		{choice.label}
	</div>
{/snippet}

<InlineField {label} {title}>
	<button
		bind:this={button}
		type="button"
		class="select-button"
		aria-label={ariaLabel}
		aria-haspopup="listbox"
		aria-expanded={open}
		popovertarget="{id}-list"
		onkeydown={buttonKey}
	>
		<span class="value">{picked?.label ?? ''}</span>
		<span class="chevron" class:open aria-hidden="true"></span>
	</button>
</InlineField>

<div
	bind:this={list}
	id="{id}-list"
	class="select-list"
	popover="auto"
	role="listbox"
	tabindex="-1"
	aria-label={ariaLabel}
	aria-activedescendant={active >= 0 ? optionId(active) : undefined}
	ontoggle={toggled}
	onkeydown={listKey}
>
	{#each choices as entry, entryIndex (entryIndex)}
		{#if 'group' in entry}
			<div class="caps group" role="presentation">{entry.group}</div>
			{#each entry.choices as choice (choice.value)}{@render option(choice, options.indexOf(choice))}{/each}
		{:else}
			{@render option(entry, options.indexOf(entry))}
		{/if}
	{/each}
</div>

<style>
	/* The box's value, with no box of its own. Names and values keep their case. Its text is
	   centered in the box's height like an input's, so the label lines up with it. */
	.select-button {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: none;
		border-radius: 0;
		background: transparent;
		font-size: inherit;
		letter-spacing: normal;
		text-transform: none;
		text-align: left;
	}
	.select-button:hover:not(:disabled) {
		background: transparent;
	}
	/* The whole box lightens on hover, like a button, since the box is what you click. */
	:global(.inline-field):has(.select-button:hover:not(:disabled)) {
		background: var(--field-hover);
	}
	/* A long pick ends in an ellipsis before the chevron, instead of running under it. */
	.value {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* A thin chevron rather than the browser's solid triangle. It flips while the list is open. */
	.chevron {
		flex: none;
		align-self: center;
		width: 6px;
		height: 6px;
		margin: 0 2px 3px 0;
		border-right: 1.5px solid var(--muted);
		border-bottom: 1.5px solid var(--muted);
		transform: rotate(45deg);
	}
	.chevron.open {
		margin-bottom: -3px;
		transform: rotate(225deg);
	}
	/* The list is a small floating panel, placed by script under or over the box. */
	.select-list {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px;
		overflow-y: auto;
		color: var(--text);
		background: var(--background-b);
		border: 1px solid var(--line);
		border-radius: var(--r);
		box-shadow: var(--shadow-floating);
		font-size: var(--text-detail);
		outline: none;
	}
	/* The same slim scrollbar as the scrolling lists. */
	@supports not selector(::-webkit-scrollbar) {
		.select-list {
			scrollbar-width: thin;
			scrollbar-color: var(--line) transparent;
		}
	}
	.select-list::-webkit-scrollbar {
		width: var(--pad);
	}
	.select-list::-webkit-scrollbar-track {
		background: transparent;
	}
	.select-list::-webkit-scrollbar-thumb {
		border: var(--scroll-thumb-inset) solid transparent;
		border-radius: 999px;
		background: var(--line) padding-box;
	}
	.option {
		padding: 0 calc(var(--pad) + 2px);
		border-radius: calc(var(--r) - 3px);
		line-height: var(--row);
		white-space: nowrap;
		cursor: pointer;
	}
	.option.active {
		background: var(--field-hover);
	}
	.option[aria-selected='true'] {
		background: var(--selected);
		color: var(--accent);
	}
	.option[aria-disabled='true'] {
		color: var(--faint);
		cursor: default;
	}
	.group {
		padding: 6px calc(var(--pad) + 2px) 2px;
		color: var(--faint);
	}
</style>
