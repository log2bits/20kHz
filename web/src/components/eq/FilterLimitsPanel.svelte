<script lang="ts">
	// One filter's limits, opened beside the filter table.
	import Panel from '../../ui/Panel.svelte';
	import RangeTable from './RangeTable.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import type { Setup } from '../../lib/setup.svelte';

	let { setup, slot, anchor, open = $bindable(false) }: { setup: Setup; slot: number | null; anchor: HTMLElement | null; open?: boolean } = $props();

	const limits = $derived(slot === null ? undefined : setup.slots[slot]);
</script>

<Panel floating title="Filter {(slot ?? 0) + 1} limits" help="filterRanges" bind:open {anchor} width={380}>
	{#if slot !== null && limits}
		<RangeTable rangeOf={(field) => limits[field]} onchange={(field, range) => setup.editSlot(slot, { ...limits, [field]: range })} />
	{/if}
	{#snippet actions()}
		<IconButton icon="everyRow" label="Use on every filter" title="Use these limits on every filter" disabled={!limits} onclick={() => limits && setup.setEverySlot(limits)} />
	{/snippet}
</Panel>
