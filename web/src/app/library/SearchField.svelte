<script lang="ts">
	// The search box. "/" anywhere outside a text field jumps to it, and Escape clears it.
	import Icon from '../ui/Icon.svelte';

	let { query = $bindable(''), placeholder }: { query?: string; placeholder: string } = $props();
	let input = $state<HTMLInputElement | null>(null);

	function globalKey(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (event.key !== '/' || target.matches('input, textarea, select')) return;
		event.preventDefault();
		input?.focus();
	}

	function key(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !query) return;
		event.preventDefault();
		query = '';
	}
</script>

<svelte:window onkeydown={globalKey} />

<label class="search">
	<Icon name="search" />
	<input bind:this={input} bind:value={query} {placeholder} aria-label="Search the library" spellcheck="false" autocomplete="off" onkeydown={key} />
	{#if query}
		<button class="bare-icon" aria-label="Clear the search" onclick={() => (query = '')}><Icon name="close" size={14} /></button>
	{:else}
		<span class="numbers key">/</span>
	{/if}
</label>

<style>
	.search {
		height: 38px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--text-quiet);
	}
	.search:focus-within {
		border-color: color-mix(in srgb, var(--accent) 60%, transparent);
	}
	input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: none;
		outline: none;
		color: var(--text-main);
		font-size: 15px;
	}
	input::placeholder {
		color: var(--text-quiet);
	}
	.key {
		font-size: 11px;
	}
</style>
