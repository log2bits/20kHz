<script lang="ts">
	// A small outlined pill, like EQ or TARGET on a curve.
	let { text, tone = 'muted', title }: { text: string; tone?: 'accent' | 'muted' | 'faint' | 'warning' | 'danger'; title?: string } = $props();
</script>

<span class="badge caps {tone}" {title}>{text}</span>

<style>
	.badge {
		--tone: var(--muted);
		flex: none;
		display: inline-flex;
		align-items: center;
		height: var(--pill-height);
		padding: 0 7px;
		border: 1px solid color-mix(in srgb, var(--tone) 50%, transparent);
		border-radius: 999px;
		corner-shape: round;
		font-size: 9.5px;
		color: var(--tone);
	}
	.accent {
		--tone: var(--accent);
	}
	.faint {
		--tone: var(--faint);
	}
	.warning {
		--tone: var(--warning);
	}
	.danger {
		--tone: var(--danger);
	}
</style>
