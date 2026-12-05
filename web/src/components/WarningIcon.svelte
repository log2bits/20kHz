<script lang="ts">
	/** A small warning triangle. `text` says what's wrong, on hover and for screen readers. */
	let { text }: { text: string } = $props();
</script>

<span class="warning" title={text} role="img" aria-label="Warning: {text}">
	<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 15 14.2H1z" /><path d="M8 6v4" class="mark" /><circle cx="8" cy="12.1" r="0.6" class="dot" /></svg>
</span>

<style>
	.warning {
		display: inline-flex;
		flex: none;
		color: var(--series-2);
		cursor: help;
	}
	svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linejoin: round;
	}
	.mark {
		stroke-linecap: round;
	}
	.dot {
		fill: currentColor;
		stroke: none;
	}
</style>
