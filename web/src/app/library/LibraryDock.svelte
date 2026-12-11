<script lang="ts">
	// The library: a search, and what it finds. Hovering a product
	// previews it on the graph, and the + on any row adds it.
	import BrandGroupView from './BrandGroup.svelte';
	import BrowseList from './BrowseList.svelte';
	import EntryRow from './EntryRow.svelte';
	import { MODE_WORDS } from './modeWords';
	import AddFileButton from './AddFileButton.svelte';
	import SearchField from './SearchField.svelte';
	import SwitchPrompt from './SwitchPrompt.svelte';
	import UploadFingerprint from './UploadFingerprint.svelte';
	import { BRAND_ROW_PX, entriesForKind, entrySections, otherMatches, productGroups } from './results';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { searchText } from '../../lib/searchText';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Preview } from './preview.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { HeadphoneKind } from '../../lib/types';


	let {
		library,
		sources,
		preview,
		workspaces,
		query = $bindable(''),
	}: { library: Library; sources: Sources; preview: Preview; workspaces: Workspaces; query?: string } = $props();
	/** A query whose switch prompt was turned down, so it stays hidden for that query. */
	let stayedFor = $state<string | null>(null);

	const database = $derived(sources.database);
	const ready = $derived(database.status === 'ready');
	const deviceKind = $derived(deviceMode.headphoneKind);
	const text = $derived(searchText(query).trim());
	const browsing = $derived(text === '');
	const speakers = $derived(deviceMode.current === 'speakers');
	const entries = $derived(entriesForKind(sources.searchEntries, deviceMode.current));
	const groups = $derived(!ready || !deviceKind || browsing ? [] : productGroups(database, text, deviceKind));
	const sections = $derived(browsing ? [] : entrySections(entries, text));
	const others = $derived(ready && !browsing ? otherMatches(database, text, deviceKind) : []);
	const prompt = $derived(groups.length === 0 && others.length > 0 && stayedFor !== text ? others[0] : null);
	const alsoFound = $derived(groups.length > 0 ? others[0] : undefined);
	const nothing = $derived(!browsing && groups.length === 0 && sections.length === 0 && !prompt);
	/** The kinds whose browsing list has been built, kept so switching back to one is quick. */
	let browsedKinds = $state<HeadphoneKind[]>([]);
	$effect(() => {
		if (ready && deviceKind && !browsedKinds.includes(deviceKind)) browsedKinds = [...browsedKinds, deviceKind];
	});

	const builtGroups = builtInSteps(() => groups, BRAND_ROW_PX);
</script>

{#if sources.upload}
	<UploadFingerprint upload={sources.upload} {library} {sources} {workspaces} />
{/if}

<aside class="dock" aria-label="Library">
	<div class="search">
		<div class="field"><SearchField bind:query placeholder={MODE_WORDS[deviceMode.current].search} /></div>
		<AddFileButton {sources} />
	</div>
	<div class="results" role="list" onpointerleave={() => preview.clear()}>
		{#if prompt}
			<SwitchPrompt match={prompt} query={query.trim()} onswitch={(mode) => workspaces.switchTo(mode)} onstay={() => (stayedFor = text)} />
		{/if}
		{#if !ready && deviceKind}
			<p class="note">{database.status === 'loading' ? 'Loading the database...' : "The measurement database didn't load."}</p>
		{/if}
		{#each builtGroups.items as group (group.brand)}
			<BrandGroupView {group} {browsing} deviceKind={deviceKind!} {database} {library} {sources} {preview} />
		{/each}
		{#each browsedKinds as kind (kind)}
			{@const shown = browsing && kind === deviceKind}
			<div hidden={!shown}>
				<BrowseList {kind} active={shown} {database} {library} {sources} {preview} />
			</div>
		{/each}
		{#if browsing && speakers}
			<h3 class="section-title">Room targets</h3>
			{#each entries as entry (entry.id)}
				<EntryRow {entry} {library} {sources} onhover={() => preview.hoverEntry(entry)} />
			{/each}
			<p class="note">Drop a mic measurement on the graph to EQ it toward a room target. REW exports work, as does any text file of frequency and dB.</p>
		{/if}
		{#if alsoFound}
			<button class="also text-button" onclick={() => workspaces.switchTo(alsoFound.mode)}>
				Also {alsoFound.count} {MODE_WORDS[alsoFound.mode].noun} matches. Switch to {MODE_WORDS[alsoFound.mode].noun}
			</button>
		{/if}
		{#each sections as section (section.kind)}
			<h3 class="section-title">{section.label}</h3>
			{#each section.entries as entry (entry.id)}
				<EntryRow {entry} {library} {sources} onhover={() => preview.hoverEntry(entry)} />
			{/each}
		{/each}
		{#if nothing}
			<p class="note">Nothing matches "{query.trim()}".</p>
		{/if}
	</div>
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
		display: flex;
		gap: 6px;
		padding: 8px;
	}
	.field {
		flex: 1;
		min-width: 0;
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
