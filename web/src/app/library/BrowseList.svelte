<script lang="ts">
	// Every brand of the kinds shown, then the groups of human ears, for browsing with nothing typed.
	// The library keeps it once it's built, hidden while a search shows, so it isn't built again.
	import BrandGroupView from './BrandGroup.svelte';
	import EarGroup from './EarGroup.svelte';
	import { earGroupsFor } from '../../lib/ears';
	import { allBrands, BRAND_ROW_PX } from './results';
	import type { HeadphoneKind } from '../../lib/types';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import type { MeasurementDb } from '../../lib/database.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Preview } from './preview.svelte';

	let {
		active,
		kinds,
		database,
		library,
		sources,
		preview,
	}: { active: boolean; kinds: readonly HeadphoneKind[]; database: MeasurementDb; library: Library; sources: Sources; preview: Preview } = $props();

	const builtGroups = builtInSteps(() => allBrands(database, kinds), BRAND_ROW_PX);
	const allBuilt = $derived(builtGroups.items.length === allBrands(database, kinds).length);
</script>

{#each builtGroups.items as group (group.brand)}
	<BrandGroupView {group} browsing {active} {database} {library} {sources} {preview} />
{/each}
<!-- Under every brand once they're all built, so they don't slide down as brands come in. -->
{#if allBuilt}
	{#each kinds as kind (kind)}
		{#each earGroupsFor(kind) as group (group.id)}
			<EarGroup {library} {sources} {preview} {group} {active} />
		{/each}
	{/each}
{/if}
