<script lang="ts">
	// An on and off setting drawn like the app's other pickers: a pair of pills, an x and a tick,
	// with the picked one's highlight sliding between them. Given text, it's a row with the text
	// on the left, and clicking the text flips it.
	import Icon from './Icon.svelte';
	import { slidingHighlight } from './slidingHighlight';
	import type { Snippet } from 'svelte';

	let {
		checked,
		label,
		disabled = false,
		title,
		onchange,
		children,
	}: { checked: boolean; label: string; disabled?: boolean; /** Shown on hover, like why it can't be changed. */ title?: string; onchange: (checked: boolean) => void; children?: Snippet } = $props();
</script>

{#snippet toggle()}
	<div class="switch pills" role="radiogroup" aria-label={label} {title} use:slidingHighlight>
		<button type="button" class="pill" class:on={!checked} role="radio" aria-checked={!checked} aria-label="Off" {disabled} onclick={() => checked && onchange(false)}><Icon name="close" size={12} /></button>
		<button type="button" class="pill" class:on={checked} role="radio" aria-checked={checked} aria-label="On" {disabled} onclick={() => !checked && onchange(true)}><Icon name="check" size={14} /></button>
	</div>
{/snippet}

{#if children}
	<!-- Anywhere in the row flips it, like a label. The pills are the control for keys, and a
	     click on them picks the one clicked. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="list-row switch-row" class:disabled {title} onclick={(event) => !disabled && !(event.target as Element).closest('.switch') && onchange(!checked)}>
		<span class="text">{@render children()}</span>
		{@render toggle()}
	</div>
{:else}
	{@render toggle()}
{/if}

<style>
	.switch-row {
		justify-content: space-between;
		cursor: pointer;
	}
	.switch-row.disabled {
		color: var(--text-off);
	}
	.text {
		min-width: 0;
	}
	.switch-row.disabled {
		cursor: default;
	}
	/* Two square pills, no wider than they need. */
	.switch {
		flex: none;
	}
	.pill {
		width: 32px;
		flex: none;
		padding: 0;
	}
	.pill:disabled {
		cursor: default;
		opacity: 0.45;
	}
</style>
