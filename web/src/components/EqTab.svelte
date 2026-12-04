<script lang="ts">
	import FilterTable from './FilterTable.svelte';
	import ImportPanel from './ImportPanel.svelte';
	import Planned from './Planned.svelte';
	import type { Studio } from '../lib/studio.svelte';

	let { studio }: { studio: Studio } = $props();
</script>

<div class="tab">
	<section>
		<h2>Filters</h2>
		{#if studio.curves}
			<FilterTable {studio} />
		{:else}
			<p class="muted">The filters show up here once a solve starts.</p>
		{/if}
	</section>

	<section>
		<h2>Import a preset</h2>
		<ImportPanel {studio} />
		<Planned title="oratory1990 PDF" detail="Read the filter table straight out of the PDF." when="Planned" />
	</section>

	<section>
		<h2>More</h2>
		<Planned title="Preference score" detail="Predicted score for the measurement before and after the EQ." when="Planned" />
		<Planned title="EQ per ear" detail="A separate fit for the left and right channel." when="Planned" />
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
</style>
