<script lang="ts">
	import Section from './Section.svelte';
	import SpecFields from './SpecFields.svelte';
	import type { SectionSpec } from './spec';

	let { sections }: { sections: SectionSpec[] } = $props();
</script>

{#each sections as section (section.title)}
	{#if !section.hidden?.()}
		<Section title={section.title} help={section.help} rule={section.rule}>
			<SpecFields fields={section.fields} />
		</Section>
	{/if}
{/each}
