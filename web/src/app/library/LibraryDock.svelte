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
	const percentileTitle = $derived(
		`How many ${MODE_WORDS[deviceMode.current].products} it sounds better than, in percent. Its average is ranked by how close it sits to the middle of the preference bounds, as most people hear it.`,
	);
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
	<div class="results" role="list" onpointerleave={() => preview.clear()}>
		{#if builtGroups.items.length > 0}
			<div class="columns" aria-hidden="true">
				<span class="percentile" title={percentileTitle}>Sound percentile</span>
				<span title="How many measurements a product has, or products a brand has">Count</span>
			</div>
		{/if}
		{#if prompt}
			<SwitchPrompt match={prompt} query={query.trim()} onswitch={(mode) => workspaces.switchTo(mode)} onstay={() => (stayedFor = text)} />
		{/if}
		{#if !ready && deviceKind}
			<p class="note">{database.status === 'loading' ? 'Loading the database...' : "The measurement database didn't load."}</p>
		{/if}
		{#each builtGroups.items as group (group.brand)}
			<BrandGroupView {group} {browsing} deviceKind={deviceKind!} {database} {library} {sources} {preview} />
		{/each}
		<!-- Under every brand once they're all built, so they don't slide down as brands come in. -->
		{#if browsing && speakers}
			<h3 class="section-title">Room targets</h3>
			{#each entries as entry (entry.id)}
				<EntryRow {entry} {library} {sources} />
			{/each}
			<p class="note">Speakers draws your mic measurements as they came. Drop one on the graph, from REW or any app that saves frequency and dB, then EQ it toward a room target.</p>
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
			<p class="note">Raw shows every curve as it came, with no DF taken off. Drop a file on the graph for speakers and the like, or search for a target.</p>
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
	/* Lined up with the numbers in ProductRow. */
	.columns {
		position: sticky;
		top: 0;
		z-index: 1;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--number-column) var(--number-column) 16px;
		column-gap: 8px;
		align-items: center;
		height: 24px;
		padding: 0 22px 0 16px;
		background: var(--surface-1);
		color: var(--text-quiet);
		font-size: var(--size-small);
		text-align: right;
		white-space: nowrap;
	}
	.columns .percentile {
		grid-column: 1 / 3;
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
