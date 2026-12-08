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
		height: 26px;
		min-width: 0;
		padding: 0 7px;
		background: var(--field);
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		cursor: text;
	}
	/* Like the dropdowns: a line only on hover, and the accent while typing. */
	.number-input:hover {
		border-color: var(--line-strong);
	}
	.number-input:focus-within {
		border-color: var(--accent);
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
		margin-left: 4px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.disabled {
		opacity: 0.45;
		cursor: default;
	}
</style>
