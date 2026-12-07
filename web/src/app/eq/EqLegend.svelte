<script lang="ts">
	// What the EQ graph draws, floating over its corner. Clicking a line's row steps it through
	// shown, dimmed and hidden, like the Compare legend's swatches.
	import Swatch from '../ui/Swatch.svelte';
	import type { Display } from '../../lib/library.svelte';
	import { FAINT_OPACITY } from '../graph/scene';
	import type { LegendRow, ShownLines } from './eqLines';

	/** A hidden line's swatch stays, faint enough to read as off, so it can be clicked back on. */
	const HIDDEN_SWATCH_OPACITY = 0.18;
	const SWATCH_OPACITY: Record<Display, number> = { solid: 1, faint: FAINT_OPACITY, hidden: HIDDEN_SWATCH_OPACITY };
	const DISPLAY_WORDS: Record<Display, string> = { solid: 'Shown', faint: 'Dimmed', hidden: 'Hidden' };

	let { rows, shown = $bindable() }: { rows: LegendRow[]; shown: ShownLines } = $props();

	function next(row: LegendRow): Display {
		const at = row.cycle.indexOf(shown[row.key]);
		return row.cycle[(at + 1) % row.cycle.length];
	}
</script>

{#if rows.length > 0}
	<div class="legend">
		{#each rows as row (row.key)}
			{@const hint = `${row.title}. ${DISPLAY_WORDS[shown[row.key]]}, click for ${DISPLAY_WORDS[next(row)].toLowerCase()}`}
			<button class="item" class:off={shown[row.key] === 'hidden'} title={hint} aria-label={hint} onclick={() => (shown = { ...shown, [row.key]: next(row) })}>
				<Swatch color={row.color} dashed={row.dashed} thick={!row.dashed && row.note.startsWith('with EQ')} opacity={SWATCH_OPACITY[shown[row.key]]} />
				<span class="name">{row.name}</span>
				{#if row.note}<span class="quiet">{row.note}</span>{/if}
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
		max-width: 440px;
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
	.item:hover {
		background: var(--surface-picked);
	}
	/* Hidden, a line's row stays to show it again, but fades. */
	.off {
		color: var(--text-off);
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
