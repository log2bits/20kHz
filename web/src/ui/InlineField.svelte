<script lang="ts">
	// The box every typed or picked value sits in, with its label inside before the value.
	import type { Snippet } from 'svelte';

	let {
		label,
		invalid = false,
		title,
		children,
		after,
	}: {
		/** Fixed text, drawn in small caps. Leave it out for a box with only a value. */
		label?: string;
		invalid?: boolean;
		title?: string;
		children: Snippet;
		/** Something after the value, like a unit. */
		after?: Snippet;
	} = $props();
</script>

<label class="inline-field" class:invalid {title}>
	{#if label}<span class="caps inline-label">{label}</span>{/if}
	{@render children()}
	{@render after?.()}
</label>

<style>
	/* On the text baseline, since the small caps label is smaller than the value. */
	.inline-field {
		display: flex;
		align-items: baseline;
		gap: var(--space-inline);
		min-width: 0;
		height: var(--row);
		padding: 0 calc(var(--pad) - 1px);
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
	}
	.inline-field:focus-within {
		border-color: var(--focus-border);
	}
	.inline-field.invalid {
		border-color: var(--invalid-border);
	}
	.inline-field.invalid :global(input) {
		color: var(--danger);
	}
	.inline-field:has(:disabled) {
		opacity: var(--disabled-opacity);
		cursor: not-allowed;
	}
	.inline-field :global(:disabled) {
		opacity: 1;
	}
	.inline-label {
		flex: none;
		color: var(--faint);
	}
	/* The value inside takes the rest of the box, with no box of its own. It's as tall as the
	   box without stretching, since a stretched item drops out of baseline alignment and the
	   label would ride up to the top. */
	.inline-field :global(input),
	.inline-field :global(select) {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: none;
		border-radius: 0;
		background: transparent;
		outline: none;
		text-overflow: ellipsis;
	}
	.inline-field :global(select:hover) {
		background: transparent;
	}
</style>
