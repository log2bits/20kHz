<script lang="ts" module>
	import type { DfStatus } from '../../lib/database.svelte';

	export interface Choice {
		value: string;
		label: string;
		disabled?: boolean;
		/** Shows the curve's DF mark after its name, as the search does. */
		dfStatus?: DfStatus | null;
		/** A quieter second line under the label. */
		detail?: string;
		/** Marks the choice a curve's fingerprint picks, saying how sure on hover. */
		hint?: string;
	}
	export interface ChoiceGroup {
		group: string;
		choices: Choice[];
	}
	/** Marks the list, so a popover it opens from doesn't count a click in it as outside. */
	export const SELECT_LIST_ATTRIBUTE = 'data-select-list';
</script>

<script lang="ts">
	import DfMark from './DfMark.svelte';
	import Icon from './Icon.svelte';

	// A dropdown drawn by the app rather than the browser, so it looks the same everywhere. A
	// native select's list is the system's own in most browsers and flashes its own colors as it
	// opens. The list opens in the top layer under the box and works from the keyboard like a
	// select. A disabled choice whose value is picked reads as a placeholder, like "Pick a curve".

	let {
		value,
		choices,
		ariaLabel,
		title,
		onchange,
	}: {
		value: string | number;
		choices: (Choice | ChoiceGroup)[];
		ariaLabel?: string;
		title?: string;
		onchange: (value: string) => void;
	} = $props();

	/** Space between the box and its list, and the least room the list keeps from the window's edge. */
	const LIST_GAP = 4;
	const EDGE = 8;
	/** The list scrolls past this height. */
	const LIST_MAX_HEIGHT = 320;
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
		if (!button || !list) return;
		const rect = button.getBoundingClientRect();
		const roomBelow = window.innerHeight - rect.bottom - LIST_GAP - EDGE;
		const roomAbove = rect.top - LIST_GAP - EDGE;
		const above = list.offsetHeight > roomBelow && roomAbove > roomBelow;
		list.style.minWidth = `${rect.width}px`;
		list.style.maxHeight = `${Math.min(LIST_MAX_HEIGHT, above ? roomAbove : roomBelow)}px`;
		list.style.left = `${Math.max(EDGE, Math.min(rect.left, window.innerWidth - list.offsetWidth - EDGE))}px`;
		list.style.top = `${above ? rect.top - LIST_GAP - list.offsetHeight : rect.bottom + LIST_GAP}px`;
	}

	/** The toggle event comes a frame after the list shows, so placing it there paints it once
	 *  at full height in the wrong spot. An animation frame runs before that first paint. */
	function beforeToggled(event: ToggleEvent) {
		if (event.newState === 'open') requestAnimationFrame(place);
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
		active = picked && !picked.disabled ? options.indexOf(picked) : -1;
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
			// Escape closes only the list, not the popover around it.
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
		<span class="label">{choice.label}{#if choice.detail}<span class="detail">{choice.detail}</span>{/if}</span>
		{#if choice.dfStatus}<DfMark status={choice.dfStatus} />{/if}
		{#if choice.hint}<span class="hint" title={choice.hint}><Icon name="fingerprint" size={14} /></span>{/if}
	</div>
{/snippet}

<button
	bind:this={button}
	type="button"
	class="select"
	class:open
	{title}
	aria-label={ariaLabel}
	aria-haspopup="listbox"
	aria-expanded={open}
	popovertarget="{id}-list"
	onkeydown={buttonKey}
>
	<span class="value" class:placeholder={picked?.disabled}>{picked?.label ?? ''}</span>
	<svg class="chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
</button>

<div
	bind:this={list}
	id="{id}-list"
	class="list"
	popover="auto"
	role="listbox"
	tabindex="-1"
	aria-label={ariaLabel}
	aria-activedescendant={active >= 0 ? optionId(active) : undefined}
	{...{ [SELECT_LIST_ATTRIBUTE]: '' }}
	onbeforetoggle={beforeToggled}
	ontoggle={toggled}
	onkeydown={listKey}
>
	{#each choices as entry, entryIndex (entryIndex)}
		{#if 'group' in entry}
			<div class="group" role="presentation">{entry.group}</div>
			{#each entry.choices as choice (choice.value)}{@render option(choice, options.indexOf(choice))}{/each}
		{:else}
			{@render option(entry, options.indexOf(entry))}
		{/if}
	{/each}
</div>

<style>
	.select {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 26px;
		min-width: 0;
		max-width: 100%;
		padding: 0 6px 0 8px;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		background: var(--field);
		color: var(--text-main);
		font: inherit;
		text-align: left;
	}
	.select:hover,
	.select.open {
		border-color: var(--line-strong);
	}
	.select:focus-visible {
		outline: none;
		border-color: var(--accent);
	}
	/* A long pick ends in an ellipsis before the chevron, instead of running under it. */
	.value {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.placeholder {
		color: var(--text-quiet);
	}
	.chevron {
		flex: none;
		color: var(--text-quiet);
		transition: transform 120ms ease-out;
	}
	.select:hover .chevron,
	.open .chevron {
		color: var(--text-main);
	}
	.open .chevron {
		transform: rotate(180deg);
	}
	/* The list floats like the app's popovers, placed by script under or over the box. */
	.list {
		max-width: 420px;
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px;
		overflow-y: auto;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		color: var(--text-main);
		font-size: var(--size-body);
		outline: none;
		scrollbar-width: thin;
		scrollbar-color: var(--line-strong) transparent;
	}
	.option .label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.detail {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.hint {
		display: flex;
		color: var(--accent);
	}
	.option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 4px 8px;
		border-radius: var(--radius-control);
		white-space: nowrap;
		cursor: pointer;
	}
	.option.active {
		background: var(--surface-picked);
	}
	.option[aria-selected='true'] {
		color: var(--accent);
	}
	.option[aria-disabled='true'] {
		color: var(--text-off);
		cursor: default;
	}
	.group {
		padding: 8px 8px 2px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
