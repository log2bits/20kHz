<script lang="ts">
	// A search box, the one every list you can search uses. Escape clears it. The Library's also
	// takes "/" from anywhere outside a text field; one in a popover is focused when it opens.
	import Icon from './Icon.svelte';

	let {
		query = $bindable(''),
		placeholder,
		label = 'Search the library',
		shortcut = true,
		autofocus = false,
	}: { query?: string; placeholder: string; label?: string; shortcut?: boolean; autofocus?: boolean } = $props();
	let input = $state<HTMLInputElement | null>(null);

	function globalKey(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (!shortcut || event.key !== '/' || target.matches('input, textarea, select')) return;
		event.preventDefault();
		input?.focus();
	}

	function focusOnOpen(node: HTMLInputElement) {
		if (autofocus) setTimeout(() => node.focus());
	}

	function key(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !query) return;
		event.preventDefault();
		query = '';
	}
</script>

<svelte:window onkeydown={globalKey} />

<label class="field-box search">
	<Icon name="search" />
	<input bind:this={input} bind:value={query} {placeholder} aria-label={label} spellcheck="false" autocomplete="off" onkeydown={key} {@attach focusOnOpen} />
	{#if query}
		<button class="bare-icon" aria-label="Clear the search" onclick={() => (query = '')}><Icon name="close" size={14} /></button>
	{:else if shortcut}
		<span class="numbers key">/</span>
	{/if}
</label>

<style>
	/* A field-box that holds the input, so it fills its row and lights up while typing. */
	.search {
		display: flex;
		color: var(--text-quiet);
	}
	.search:focus-within {
		box-shadow: var(--edge-focus);
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		padding: 0;
		background: none;
		outline: none;
		color: var(--text-main);
		font-size: var(--size-body);
	}
	input::placeholder {
		color: var(--text-quiet);
	}
	.key {
		font-size: var(--size-caption);
	}
</style>
