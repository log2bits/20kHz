<script lang="ts">
	// What the EQ graph draws, floating over its corner. Clicking a line's row turns it on or off.
	// When the EQ fits adjusted curves, a switch picks them or the curves as measured.
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import type { EqView, LegendRow, ShownLines } from './eqLines';

	/** An off line's swatch stays, faint enough to read as off, so it can be clicked back on. */
	const OFF_SWATCH_OPACITY = 0.18;
	const VIEW_CHOICES: { value: EqView; label: string }[] = [
		{ value: 'fitted', label: 'As most hear it' },
		{ value: 'measured', label: 'As measured' },
	];

	let { rows, hasFittedView, shown = $bindable() }: { rows: LegendRow[]; hasFittedView: boolean; shown: ShownLines } = $props();
</script>

{#if rows.length > 0}
	<div class="legend">
		{#if hasFittedView}
			<div class="view">
				<Segmented label="Curves" value={shown.view} choices={VIEW_CHOICES} onchange={(view: EqView) => (shown = { ...shown, view })} />
			</div>
		{/if}
		{#each rows as row (row.key)}
			{@const on = shown.lines[row.key]}
			{@const hint = `${row.title}. ${on ? 'Shown, click to hide' : 'Hidden, click to show'}`}
			<button class="item" class:off={!on} title={hint} aria-label={hint} aria-pressed={on} onclick={() => (shown = { ...shown, lines: { ...shown.lines, [row.key]: !on } })}>
				<Swatch color={row.color} dashed={row.dashed} thick={row.thick} opacity={on ? 1 : OFF_SWATCH_OPACITY} />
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
		border-radius: var(--radius-floating);
		font-size: 13.5px;
	}
	.view {
		padding: 3px 3px 6px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 28px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		text-align: left;
	}
	.item:hover {
		background: var(--surface-picked);
	}
	/* Off, a line's row stays to show it again, but fades. */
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
