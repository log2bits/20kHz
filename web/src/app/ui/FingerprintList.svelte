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

<div class="stack">
	{#each shown as row (row.key)}
		<div class="list-row" class:picked={row.key === current} title={row.similar.length ? `${row.label}, or ${row.similar.join(', ')}` : row.label}>
			<span class="mark">
				{#if row.key === current}<Icon name="check" size={14} />{:else if row.category}<Icon name={row.category === 'iem' ? 'inEar' : 'headphones'} device size={14} />{/if}
			</span>
			<span class="label">{row.label}{#if row.similar.length}<span class="similar">+{row.similar.length}</span>{/if}</span>
			<span class="chance numbers end">{chanceText(row.probability)}</span>
		</div>
	{/each}
	{#if hidden > 0}
		<button class="list-row action more" onclick={() => (showAll = true)}>{hidden} under 1%</button>
	{/if}
</div>

<style>
	.list-row {
		color: var(--text-quiet);
	}
	.list-row.picked {
		color: var(--text-main);
	}
	.mark {
		display: flex;
		flex: none;
		width: 16px;
	}
	.label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.similar {
		margin-left: var(--gap);
		color: var(--text-off);
	}
	.more {
		color: var(--text-quiet);
	}
</style>
