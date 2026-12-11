<script lang="ts">
	// Every brand of one kind of headphone, then its groups of human ears, for browsing with
	// nothing typed. The library keeps one per kind once it's been shown, hidden while another
	// kind is, so switching kinds doesn't build hundreds of rows again.
	import BrandGroupView from './BrandGroup.svelte';
	import EarGroup from './EarGroup.svelte';
	import { earGroupsFor } from '../../lib/ears';
	import { allBrands, BRAND_ROW_PX } from './results';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { HeadphoneKind } from '../../lib/types';
	import type { Preview } from './preview.svelte';

	let {
		kind,
		active,
		database,
		library,
		sources,
		preview,
	}: { kind: HeadphoneKind; active: boolean; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	const builtGroups = builtInSteps(() => allBrands(database, kind), BRAND_ROW_PX);
	const allBuilt = $derived(builtGroups.items.length === allBrands(database, kind).length);
</script>

{#each builtGroups.items as group (group.brand)}
	<BrandGroupView {group} browsing {active} deviceKind={kind} {database} {library} {sources} {preview} />
{/each}
<!-- Under every brand once they're all built, so they don't slide down as brands come in. -->
{#if allBuilt}
	{#each earGroupsFor(kind) as group (group.id)}
		<EarGroup {library} {sources} {preview} {group} {active} />
	{/each}
{/if}
