<script lang="ts">
	// The library: what the graph is drawn for, a search, and what it finds. Hovering a product
	// previews it on the graph, and the + on any row adds it.
	import BrandGroupView from './BrandGroup.svelte';
	import EarGroup from './EarGroup.svelte';
	import { earGroupsFor } from '../../lib/ears';
	import EntryRow from './EntryRow.svelte';
	import { MODE_WORDS } from './modeWords';
	import ModeSwitch from './ModeSwitch.svelte';
	import SearchField from './SearchField.svelte';
	import SwitchPrompt from './SwitchPrompt.svelte';
	import UploadKindPrompt from './UploadKindPrompt.svelte';
	import { allBrands, entriesForKind, entrySections, otherMatches, productGroups } from './results';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { searchText } from '../../lib/searchText';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Preview } from './preview.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import { tick } from 'svelte';


	let { library, sources, preview, workspaces, player, query = $bindable('') }: { library: Library; sources: Sources; preview: Preview; workspaces: Workspaces; player: Player; query?: string } = $props();
	/** A query whose switch prompt was turned down, so it stays hidden for that query. */
	let stayedFor = $state<string | null>(null);

	const database = $derived(sources.database);
	const ready = $derived(database.status === 'ready');
	const deviceKind = $derived(deviceMode.deviceKind);
	const text = $derived(searchText(query).trim());
	const browsing = $derived(text === '');
	const speakers = $derived(deviceMode.current === 'speakers');
	const entries = $derived(entriesForKind(sources.searchEntries, deviceMode.current));
	const groups = $derived(!ready || !deviceKind ? [] : browsing ? allBrands(database, deviceKind) : productGroups(database, text, deviceKind));
	const sections = $derived(browsing ? [] : entrySections(entries, text));
	const others = $derived(ready && !browsing ? otherMatches(database, text, deviceKind) : []);
	const prompt = $derived(groups.length === 0 && others.length > 0 && stayedFor !== text ? others[0] : null);
	const alsoFound = $derived(groups.length > 0 ? others[0] : undefined);
	/** The brand drilled into while browsing. A search shows every match, and clearing it comes
	 *  back here. */
	let drilledBrand = $state<string | null>(null);
	const drilled = $derived(browsing && drilledBrand !== null ? groups.find((group) => group.brand === drilledBrand) : undefined);
	// A brand that isn't in this mode's list can't stay drilled into.
	$effect(() => {
		if (ready && drilledBrand !== null && !groups.some((group) => group.brand === drilledBrand) && browsing) drilledBrand = null;
	});
	let results = $state<HTMLDivElement | null>(null);
	/** Where the brand list was scrolled to, so going back lands on the brand just left. */
	let listScroll = 0;

	function drillInto(brand: string) {
		listScroll = results?.scrollTop ?? 0;
		drilledBrand = brand;
		results?.scrollTo({ top: 0 });
	}

	async function drillOut() {
		drilledBrand = null;
		await tick();
		results?.scrollTo({ top: listScroll });
	}
	const nothing = $derived(!browsing && groups.length === 0 && sections.length === 0 && !prompt);

	/** As .brand-row sets it in BrandGroup. */
	const BRAND_ROW_PX = 34;
	const builtGroups = builtInSteps(() => groups, BRAND_ROW_PX);
</script>

{#if sources.uploadKind}
	<UploadKindPrompt upload={sources.uploadKind} onmove={(mode) => workspaces.moveUpload(mode)} onstay={() => (sources.uploadKind = null)} />
{/if}

<aside class="dock" aria-label="Library">
	<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
	<div class="search"><SearchField bind:query placeholder={MODE_WORDS[deviceMode.current].search} /></div>
	<div bind:this={results} class="results" role="list" onpointerleave={() => preview.clear()}>
		{#if prompt}
			<SwitchPrompt match={prompt} query={query.trim()} onswitch={(mode) => workspaces.switchTo(mode)} onstay={() => (stayedFor = text)} />
		{/if}
		{#if !ready && deviceKind}
			<p class="note">{database.status === 'loading' ? 'Loading the database...' : "The measurement database didn't load."}</p>
		{/if}
		{#if drilled}
			<BrandGroupView group={drilled} {browsing} drilled onback={drillOut} deviceKind={deviceKind!} {database} {library} {sources} {preview} />
		{:else}
			{#each builtGroups.items as group (group.brand)}
				<BrandGroupView {group} {browsing} onopen={() => drillInto(group.brand)} deviceKind={deviceKind!} {database} {library} {sources} {preview} />
			{/each}
		{/if}
		<!-- Under every brand once they're all built, so they don't slide down as brands come in. -->
		{#if drilled}
			<!-- Drilled into a brand, nothing else is listed. -->
		{:else if browsing && speakers}
			<h3 class="section-title">Room targets</h3>
			{#each entries as entry (entry.id)}
				<EntryRow {entry} {library} {sources} />
			{/each}
			<p class="note">Drop a mic measurement on the graph to EQ it toward a room target. REW exports work, as does any text file of frequency and dB.</p>
		{:else if browsing && builtGroups.items.length === groups.length}
			{#each earGroupsFor(deviceKind) as group (group.id)}
				<EarGroup {library} {sources} {preview} {group} />
			{/each}
		{/if}
		{#if alsoFound}
			<button class="also text-button" onclick={() => workspaces.switchTo(alsoFound.mode)}>
				Also {alsoFound.count} {MODE_WORDS[alsoFound.mode].noun} matches. Switch to {MODE_WORDS[alsoFound.mode].noun}
			</button>
		{/if}
		{#each sections as section (section.kind)}
			<h3 class="section-title">{section.label}</h3>
			{#each section.entries as entry (entry.id)}
				<EntryRow {entry} {library} {sources} />
			{/each}
		{/each}
		{#if nothing}
			<p class="note">Nothing matches "{query.trim()}".</p>
		{/if}
		{#if browsing && !deviceKind && !speakers}
			<p class="note">Raw shows curves as measured, with no DF compensation. Drop a file on the graph, or search for a target.</p>
		{/if}
	</div>
	<PlayerDock {player} />
</aside>

<style>
	.dock {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: var(--surface-1);
	}
	.search {
		flex: none;
		padding: 8px;
	}
	.results {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding-bottom: 16px;
	}
	h3 {
		padding: 18px 16px 6px;
	}
	.note {
		margin: 14px 16px;
	}
	.also {
		margin: 10px 10px 0;
		font-size: var(--size-small);
		text-align: left;
	}
</style>
