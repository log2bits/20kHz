<script lang="ts">
	// A titled group inside a panel. Boxed, the title sits on the box's top line. With `rule`, it's
	// a title with a line after it and no box, for splitting a panel more lightly.
	import type { Snippet } from 'svelte';
	import HelpButton from './HelpButton.svelte';
	import type { HelpId } from './help';

	let {
		title,
		help,
		rule = false,
		count,
		action,
		children,
	}: {
		title: string;
		help?: HelpId;
		rule?: boolean;
		/** A number beside the title, like how many filters are in use. */
		count?: string | number;
		/** A small button after the title, like a gear for more settings. */
		action?: Snippet;
		children: Snippet;
	} = $props();
</script>

{#snippet heading()}
	<span class="caps heading-text">{title}</span>
	{#if help}<HelpButton topic={help} />{/if}
	{#if count !== undefined}<span class="count">{count}</span>{/if}
	{@render action?.()}
{/snippet}

{#if rule}
	<div class="ruled">
		<h3 class="rule-title">{@render heading()}</h3>
		{@render children()}
	</div>
{:else}
	<fieldset class="section">
		<legend>{@render heading()}</legend>
		{@render children()}
	</fieldset>
{/if}

<style>
	/* Trimmed to its capitals, so centering lines up the letters with the help button. */
	.heading-text {
		text-box: trim-both cap alphabetic;
		color: var(--faint);
	}
	.count {
		text-box: trim-both cap alphabetic;
		color: var(--faint);
		font-size: var(--text-small);
	}
	.section {
		margin: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		/* The top line runs through the legend's middle, so the space under the line matches the
		   padding on the other sides. */
		padding: calc(var(--fieldset-pad) - var(--legend-height) / 2) var(--fieldset-pad) var(--fieldset-pad);
		border: 1px solid var(--line);
		border-radius: var(--r-fieldset);
	}
	/* Like a panel's title, the legend's text lines up with the text inside the boxes below it. */
	legend {
		display: flex;
		align-items: center;
		gap: 6px;
		height: var(--legend-height);
		padding: 0 var(--legend-gap);
	}
	.ruled {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
	}
	/* Text outside a box sits one padding in, level with the text inside boxes. */
	.rule-title {
		display: flex;
		align-items: center;
		gap: 6px;
		height: var(--legend-height);
		padding: 0 var(--pad);
		font-weight: 400;
	}
	.rule-title::after {
		content: '';
		flex: 1;
		margin-left: 2px;
		border-top: 1px solid var(--line);
	}
</style>
