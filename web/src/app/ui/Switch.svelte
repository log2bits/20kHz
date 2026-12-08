<script lang="ts">
	// An on and off switch drawn by the app, for any setting that's either on or off. Given text,
	// it's a row with the text on the left, which clicks the switch too.
	import type { Snippet } from 'svelte';

	let {
		checked,
		label,
		disabled = false,
		onchange,
		children,
	}: { checked: boolean; label: string; disabled?: boolean; onchange: (checked: boolean) => void; children?: Snippet } = $props();
</script>

{#snippet toggle()}
	<button type="button" class="switch" class:on={checked} role="switch" aria-checked={checked} aria-label={label} {disabled} onclick={() => onchange(!checked)}></button>
{/snippet}

{#if children}
	<label class="row" class:disabled>
		<span class="text">{@render children()}</span>
		{@render toggle()}
	</label>
{:else}
	{@render toggle()}
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 26px;
		cursor: pointer;
	}
	.row.disabled {
		cursor: default;
		color: var(--text-off);
	}
	.text {
		min-width: 0;
	}
	.switch {
		position: relative;
		flex: none;
		width: 30px;
		height: 16px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		background: var(--surface-picked);
		transition: background 120ms ease-out;
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--text-quiet);
		transition:
			left 120ms ease-out,
			background 120ms ease-out;
	}
	.switch:hover:not(:disabled)::after {
		background: var(--text-main);
	}
	.on {
		background: var(--accent);
	}
	.on::after,
	.on:hover:not(:disabled)::after {
		left: 17px;
		background: var(--on-accent);
	}
	.switch:disabled {
		cursor: default;
		opacity: 0.45;
	}
	@media (prefers-reduced-motion: reduce) {
		.switch,
		.switch::after {
			transition: none;
		}
	}
</style>
