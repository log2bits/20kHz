<script lang="ts">
	// A curve's fingerprint as a short ranked list: the likeliest rows, then the rest on request.
	// The row in use is marked, and a row that can be picked is a button.
	import Icon from './Icon.svelte';
	import { chanceText, type FingerprintRow } from '../../lib/fingerprint';

	let {
		rows,
		first = 3,
		current = null,
		onpick,
		canPick = () => true,
	}: { rows: FingerprintRow[]; first?: number; current?: string | null; onpick?: (row: FingerprintRow) => void; canPick?: (row: FingerprintRow) => boolean } = $props();

	let showAll = $state(false);
	const shown = $derived(showAll ? rows : rows.slice(0, first));
	const hidden = $derived(rows.length - shown.length);
</script>

<div class="list">
	{#each shown as row (row.key)}
		{@const pickable = !!onpick && canPick(row) && row.key !== current}
		<button class="row" class:current={row.key === current} disabled={!pickable} onclick={() => onpick?.(row)}>
			<span class="mark">
				{#if row.key === current}<Icon name="check" size={14} />{:else if row.category}<Icon name={row.category === 'iem' ? 'inEar' : 'headphones'} device size={14} />{/if}
			</span>
			<span class="label">
				{row.label}
				{#if row.similar.length}<span class="similar" title="Looks the same as {row.similar.join(', ')}">+{row.similar.length} similar</span>{/if}
			</span>
			<span class="chance numbers">{chanceText(row.probability)}</span>
		</button>
	{/each}
	{#if hidden > 0}
		<button class="more text-button" onclick={() => (showAll = true)}>{hidden} more</button>
	{/if}
</div>

<style>
	.list {
		display: flex;
		flex-direction: column;
		margin: 4px -6px 0;
	}
	.row {
		display: grid;
		grid-template-columns: 14px minmax(0, 1fr) auto;
		align-items: center;
		column-gap: 8px;
		min-height: 26px;
		padding: 0 6px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-small);
		text-align: left;
	}
	.row:disabled {
		cursor: default;
	}
	.row:enabled:hover {
		background: var(--surface-hover);
		color: var(--text-main);
	}
	.row.current {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.mark {
		display: flex;
	}
	.label {
		min-width: 0;
	}
	.similar {
		margin-left: 0.4em;
		color: var(--text-off);
	}
	.chance {
		text-align: right;
	}
	.more {
		align-self: flex-start;
		margin-left: 0;
		font-size: var(--size-small);
	}
</style>
