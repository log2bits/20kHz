<script lang="ts">
	// Which EQ software the filters are for, as a section of a panel.
	import Section from '../ui/Section.svelte';
	import SoftwarePicker from './SoftwarePicker.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, setup }: { studio: Studio; setup: Setup } = $props();
</script>

<Section title="Which EQ software?">
	<SoftwarePicker {studio} {setup} />
</Section>
