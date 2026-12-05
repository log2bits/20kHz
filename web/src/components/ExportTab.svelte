<script lang="ts">
	import ExportPanel from './ExportPanel.svelte';
	import Planned from './Planned.svelte';
	import type { Studio } from '../lib/studio.svelte';

	let { studio }: { studio: Studio } = $props();

	const name = $derived(studio.inputs.measurement?.meta.name ?? 'Measurement');
</script>

<div class="tab">
	<section>
		<h2>Copy into your EQ app</h2>
		{#if studio.solution && studio.inputs.profile}
			<ExportPanel solution={studio.solution} sampleRate={studio.inputs.profile.sample_rate} {name} />
		{:else}
			<p class="muted">The export shows up here once there's a solve.</p>
		{/if}
	</section>

	<section>
		<h2>More</h2>
		<Planned title="Share link" detail="A URL that opens this exact setup and EQ." when="Milestone 5" />
		<Planned title="Save projects" detail="Keep setups in the browser and use the app offline." when="Planned" />
		<Planned title="Graphic EQ" detail="Solve for fixed-band graphic EQs, not just parametric ones." when="Planned" />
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
		font-size: var(--text-detail);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
</style>
