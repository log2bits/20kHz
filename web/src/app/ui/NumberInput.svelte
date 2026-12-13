<script lang="ts">
	// A number to type, or a list of them, or with `kind` text a name. The change goes out on
	// Enter or when the box loses focus, and Escape puts back what it had.
	let {
		value,
		label,
		unit = '',
		placeholder = '',
		disabled = false,
		title,
		kind = 'number',
		onchange,
	}: { value: string | number | null; label: string; unit?: string; placeholder?: string; disabled?: boolean; title?: string; kind?: 'number' | 'list' | 'text'; onchange: (text: string) => void } = $props();

	/** What's typed, until it's sent or dropped. */
	let typed = $state<string | null>(null);
	const valueText = $derived(value === null ? '' : String(value));

	function send() {
		if (typed !== null && typed.trim() !== valueText) onchange(typed.trim());
		typed = null;
	}

	function keyDown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
		if (event.key === 'Enter') event.currentTarget.blur();
		if (event.key === 'Escape') {
			typed = null;
			event.currentTarget.blur();
		}
	}
</script>

<label class="number-input" class:disabled {title}>
	<input
		class:numbers={kind !== 'text'}
		class:left={kind !== 'number'}
		inputmode={kind === 'number' ? 'decimal' : 'text'}
		autocomplete="off"
		spellcheck="false"
		aria-label={label}
		{placeholder}
		{disabled}
		value={typed ?? valueText}
		oninput={(event) => (typed = event.currentTarget.value)}
		onkeydown={keyDown}
		onblur={send}
	/>
	{#if unit}<span class="unit">{unit}</span>{/if}
</label>

<style>
	.number-input {
		display: flex;
		align-items: center;
		gap: var(--gap);
		height: var(--control);
		min-width: 0;
		padding: 0 var(--inset);
		background: var(--surface-2);
		border: 0;
		box-shadow: var(--edge-control);
		border-radius: var(--radius-control);
		cursor: text;
	}
	.number-input:hover {
		box-shadow: var(--edge-control-hover);
	}
	.number-input:focus-within {
		box-shadow: var(--edge-focus);
	}
	input {
		flex: 1;
		width: 0;
		min-width: 0;
		padding: 0;
		border: 0;
		outline: 0;
		background: none;
		text-align: right;
	}
	input.left {
		text-align: left;
	}
	.unit {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.disabled {
		opacity: 0.45;
		cursor: default;
	}
</style>
