<script lang="ts">
	// A curve's fingerprint as a short ranked list, one line a row: the rows of 1% or more, then
	// the rest folded into one line that opens them. The row in use is marked.
	import Icon from './Icon.svelte';
	import { chanceText, type FingerprintRow } from '../../lib/fingerprint';

	const SHOWN_FROM = 0.01;

	let { rows, current = null }: { rows: FingerprintRow[]; current?: string | null } = $props();

	let showAll = $state(false);
	const shown = $derived(showAll ? rows : rows.filter((row) => row.probability >= SHOWN_FROM || row.key === current));
	const hidden = $derived(rows.length - shown.length);
</script>

<div class="list">
	{#each shown as row (row.key)}
		<div class="row" class:current={row.key === current} title={row.similar.length ? `${row.label}, or ${row.similar.join(', ')}` : row.label}>
			<span class="mark">
				{#if row.key === current}<Icon name="check" size={14} />{:else if row.category}<Icon name={row.category === 'iem' ? 'inEar' : 'headphones'} device size={14} />{/if}
			</span>
			<span class="label">{row.label}{#if row.similar.length}<span class="similar">+{row.similar.length}</span>{/if}</span>
			<span class="chance numbers">{chanceText(row.probability)}</span>
		</div>
	{/each}
	{#if hidden > 0}
		<button class="more text-button" onclick={() => (showAll = true)}>{hidden} under 1%</button>
	{/if}
</div>

<style>
	.list {
		display: flex;
		flex-direction: column;
		margin: 0 -6px;
	}
	.row {
		display: grid;
		grid-template-columns: 14px minmax(0, 1fr) auto;
		align-items: center;
		column-gap: 8px;
		height: 24px;
		padding: 0 6px;
		border-radius: var(--radius-control);
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.row.current {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.mark {
		display: flex;
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
