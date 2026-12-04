<script lang="ts">
	import { formatFrequency } from '../lib/plot';
	import type { FilterReport } from '../lib/types';

	let { filters, height }: { filters: FilterReport[]; height: number } = $props();

	/** Filters that change rms z by less than this aren't worth a bar. */
	const NEGLIGIBLE = 0.005;

	const largest = $derived(Math.max(NEGLIGIBLE, ...filters.map((entry) => entry.knockout_rms_z)));
</script>

<figure class="knockout" style:min-height="{height}px">
	<figcaption>
		<h3>Knockout</h3>
		<div class="stats">How much worse the fit gets, in rms z, with each filter turned off and nothing refitted.</div>
	</figcaption>
	<ol>
		{#each filters as entry, index (index)}
			{@const value = entry.knockout_rms_z}
			<li>
				<span class="label mono">{index + 1}. {formatFrequency(entry.filter.frequency)} Hz, {entry.filter.gain >= 0 ? '+' : ''}{entry.filter.gain.toFixed(1)} dB</span>
				<span class="track">
					{#if value >= NEGLIGIBLE}<span class="bar" style:width="{(100 * value) / largest}%"></span>{/if}
				</span>
				<span class="value mono">{value >= NEGLIGIBLE ? `+${value.toFixed(3)}` : 'unused'}</span>
			</li>
		{/each}
	</ol>
</figure>

<style>
	.knockout {
		margin: 0;
	}
	h3 {
		font-size: 15px;
	}
	.stats {
		color: var(--text-secondary);
		font-size: 12px;
		margin-bottom: 8px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: grid;
		grid-template-columns: 12.5em minmax(0, 1fr) 4.5em;
		gap: 8px;
		align-items: center;
		font-size: 12px;
	}
	.label {
		color: var(--text-secondary);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.track {
		height: 10px;
		background: var(--grid);
		border-radius: 2px;
		overflow: hidden;
	}
	.bar {
		display: block;
		height: 100%;
		background: var(--after);
	}
	.value {
		text-align: right;
		color: var(--muted);
	}
</style>
