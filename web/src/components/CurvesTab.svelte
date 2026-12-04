<script lang="ts">
	import Planned from './Planned.svelte';
	import type { CurveSlot, Setup } from '../lib/setup.svelte';

	let { setup }: { setup: Setup } = $props();

	const SLOT_LABELS: Record<CurveSlot, string> = {
		measurement: 'Measurement',
		compensation: 'DF curve',
		upper: 'Upper bound',
		lower: 'Lower bound',
		target: 'Target',
	};
	const entries = $derived(Object.entries(setup.loaded) as [CurveSlot, NonNullable<(typeof setup.loaded)[CurveSlot]>][]);
</script>

<div class="tab">
	<section>
		<h2>Loaded curves</h2>
		{#if entries.length === 0}
			<p class="muted">Nothing loaded yet.</p>
		{:else}
			<ul>
				{#each entries as [slot, loaded] (slot)}
					<li>
						<span class="role">{SLOT_LABELS[slot]}</span>
						<strong>{loaded.curve.meta.name}</strong>
						<span class="note">{loaded.note}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section>
		<h2>Tools</h2>
		<Planned title="Smoothing" detail="1/3, 1/6, 1/12 or 1/24 octave, on the graph only." when="Planned" />
		<Planned title="Curve math" detail="Average, subtract, normalize, tilt and align curves into a new one." when="Planned" />
		<Planned title="History" detail="Every change in a list, with undo." when="Planned" />
	</section>
</div>

<style>
	.tab {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 10px;
		background: var(--panel);
		border: 1px solid var(--grid);
		border-radius: var(--radius);
		overflow-wrap: anywhere;
	}
	.role {
		font-size: 11px;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}
	.note {
		font-size: 12px;
		color: var(--text-secondary);
	}
</style>
