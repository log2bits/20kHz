<script lang="ts">
	// What the EQ graph draws, floating over its corner. The target and the measurement with
	// the EQ on are always there. The rest switch on and off here.
	import Swatch from '../ui/Swatch.svelte';
	import type { Library } from '../../lib/library.svelte';
	import { COLORS } from '../../lib/plot';
	import type { ShownLines } from './eqLines';

	let { library, shown = $bindable(), hasAdjusted }: { library: Library; shown: ShownLines; hasAdjusted: boolean } = $props();

	const measurement = $derived(library.measurement);
	const target = $derived(library.target);
	const toggles = $derived(
		[
			{ key: 'before' as const, label: 'Before EQ', color: measurement ? library.colorOf(measurement) : COLORS.before, title: 'The measurement as it was, before the EQ' },
			{ key: 'eqCurve' as const, label: 'EQ curve', color: COLORS.eq, title: "The EQ's own curve, every filter added up" },
			{ key: 'filters' as const, label: 'Each filter', color: 'var(--text-quiet)', title: "Each filter's own curve" },
			{ key: 'adjusted' as const, label: 'As most hear it', color: COLORS.after, dashed: true, title: 'What the EQ fits: the measurement with the EQ on, and the target, both adjusted for what the data knows about measurements and ears', hidden: !hasAdjusted },
		].filter((toggle) => !toggle.hidden),
	);
</script>

{#if measurement}
	<div class="legend">
		<div class="item"><Swatch color={COLORS.after} thick /><span class="name">{measurement.name}</span><span class="quiet">with EQ</span></div>
		{#if target}<div class="item"><Swatch color={library.colorOf(target)} dashed /><span class="name">{target.name}</span><span class="quiet">target</span></div>{/if}
		<div class="rule" aria-hidden="true"></div>
		{#each toggles as toggle (toggle.key)}
			<button class="item toggle" class:off={!shown[toggle.key]} aria-pressed={shown[toggle.key]} title={toggle.title} onclick={() => (shown = { ...shown, [toggle.key]: !shown[toggle.key] })}>
				<Swatch color={toggle.color} dashed={toggle.dashed} />
				<span>{toggle.label}</span>
			</button>
		{/each}
	</div>
{/if}

<style>
	.legend {
		position: absolute;
		left: 16px;
		top: 16px;
		z-index: 2;
		display: flex;
		flex-direction: column;
		max-width: 340px;
		padding: 5px;
		background: var(--surface-1);
		border: 1px solid var(--line-soft);
		border-radius: 5px;
		font-size: 13.5px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		padding: 0 8px;
		border: 0;
		border-radius: 4px;
		background: none;
		text-align: left;
	}
	.toggle:hover {
		background: var(--surface-picked);
	}
	/* Switched off, a line's row stays to switch it back on, but fades. */
	.off {
		color: var(--text-off);
	}
	.off :global(svg) {
		opacity: 0.35;
	}
	.rule {
		height: 1px;
		margin: 4px 8px;
		background: var(--line-strong);
	}
	.name {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.quiet {
		color: var(--text-quiet);
		white-space: nowrap;
	}
</style>
