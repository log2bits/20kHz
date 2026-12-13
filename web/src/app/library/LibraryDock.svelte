<script lang="ts" module>
	/** The database to find curves in, the curves you brought in yourself, or your gear. */
	export type LibraryView = 'database' | 'files' | 'gear';
</script>

<script lang="ts">
	// The library: a search, and what it finds in the database, your files or your gear.
	// Hovering a product previews it on the graph, and the + on any row adds it. Your files that
	// match a search show above the database's.
	import BrandGroupView from './BrandGroup.svelte';
	import BrowseList from './BrowseList.svelte';
	import EntryRow from './EntryRow.svelte';
	import FileRow from './FileRow.svelte';
	import AddFileButton from './AddFileButton.svelte';
	import SearchField from './SearchField.svelte';
	import UploadFingerprint from './UploadFingerprint.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Icon from '../ui/Icon.svelte';
	import GearList from '../gear/GearList.svelte';
	import AddGearPopover from '../gear/AddGearPopover.svelte';
	import { useGear } from '../../lib/gearControl.svelte';
	import { BRAND_ROW_PX, entriesForKind, entrySections, PRODUCT_KINDS, productGroups } from './results';
	import { graphScale } from '../../lib/graphScale.svelte';
	import type { CatalogEntry } from '../../lib/catalog';
	import { builtInSteps } from '../../lib/builtInSteps.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { searchText } from '../../lib/searchText';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Preview } from './preview.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';


	let {
		library,
		sources,
		preview,
		workspaces,
		query = $bindable(''),
		view = $bindable('database'),
	}: { library: Library; sources: Sources; preview: Preview; workspaces: Workspaces; query?: string; view?: LibraryView } = $props();
	const gear = useGear();
	let addGearButton = $state<HTMLButtonElement | null>(null);
	let addingGear = $state(false);
	const VIEW_CHOICES: { value: LibraryView; label: string; hint: string }[] = [
		{ value: 'database', label: 'Database', hint: 'Find headphones, in-ears, speakers and targets' },
		{ value: 'files', label: 'My files', hint: 'Files you added, measured or digitized, saved in this browser' },
		{ value: 'gear', label: 'My gear', hint: 'The headphones, in-ears and speakers you have' },
	];
	/** Typing a search on My gear looks in the database. On My files it narrows your files. */
	$effect(() => {
		if (query.trim() !== '' && view === 'gear') view = 'database';
	});

	const database = $derived(sources.database);
	const ready = $derived(database.status === 'ready');
	const text = $derived(searchText(query).trim());
	const browsing = $derived(text === '');
	const speakers = $derived(deviceMode.current === 'speakers');
	/** Targets and the like of every kind, each once. */
	const entries = $derived.by(() => {
		const seen = new Map<string, CatalogEntry>();
		for (const mode of ['headphones', 'iem', 'speakers'] as const) for (const entry of entriesForKind(sources.searchEntries, mode)) seen.set(entry.id, entry);
		return [...seen.values()];
	});
	const roomTargets = $derived(entriesForKind(sources.searchEntries, 'speakers'));
	/** The kinds the graph shows: one on a DF view, else every kind, brands holding their
	 *  products of all of them. */
	const kinds = $derived(graphScale.dfKind ? [graphScale.dfKind] : PRODUCT_KINDS);
	const groups = $derived(!ready || browsing ? [] : productGroups(database, text, kinds));
	const sections = $derived(browsing ? [] : entrySections(entries, text));
	const myFiles = $derived(sources.myFiles.files);
	const matchingFiles = $derived(browsing ? myFiles : myFiles.filter((file) => searchText(file.name).includes(text)));
	const nothing = $derived(!browsing && groups.length === 0 && sections.length === 0 && matchingFiles.length === 0);
	/** The browsing list is built once, then kept, hidden while a search shows. */
	let browsed = $state(false);
	$effect(() => {
		if (ready && browsing) browsed = true;
	});

	const builtGroups = builtInSteps(() => groups, BRAND_ROW_PX);
</script>

{#if sources.upload}
	<UploadFingerprint upload={sources.upload} {library} {sources} {workspaces} />
{/if}

<aside class="side-panel panel" aria-label="Library">
	<div class="title-row">
		<h2>Library</h2>
	</div>
	<div class="stack">
		<SearchField bind:query placeholder="Search every brand, model and target" />
		<Segmented label="Show" value={view} choices={VIEW_CHOICES} onchange={(next) => (view = next)} />
	</div>
	{#if view === 'gear'}
		<button bind:this={addGearButton} class="control add" class:picked={addingGear} title="Add headphones, in-ears or speakers you have, from the database, your files or a new file" onclick={() => (addingGear = !addingGear)}><Icon name="plus" size={15} />Add gear</button>
		<div class="results">
			<GearList control={gear} {library} {sources} />
		</div>
	{:else if view === 'files'}
		<AddFileButton {sources} />
		<div class="results stack" role="list">
			{#each matchingFiles as file (file.id)}
				<FileRow {file} {library} {sources} />
			{:else}
				<p class="note">{myFiles.length === 0 ? 'Files you add with the button above or drop on the graph are saved here, in this browser. So are measurements from Measure and curves from Digitize.' : `None of your files match "${query.trim()}".`}</p>
			{/each}
		</div>
	{:else}
		<!-- Groups a group apart: the brands, then each section of a search. -->
		<div class="results groups" role="list" onpointerleave={() => preview.clear()}>
			{#if !browsing && matchingFiles.length > 0}
				<section class="stack">
					<h3 class="title-row">My files</h3>
					{#each matchingFiles as file (file.id)}
						<FileRow {file} {library} {sources} />
					{/each}
				</section>
			{/if}
			{#if !ready}
				<p class="note">{database.status === 'loading' ? 'Loading the database...' : "The measurement database didn't load."}</p>
			{/if}
			{#each builtGroups.items as group (group.brand)}
				<BrandGroupView {group} {browsing} {database} {library} {sources} {preview} />
			{/each}
			{#if browsed}
				<div class="stack browse" hidden={!browsing}>
					<BrowseList active={browsing} {kinds} {database} {library} {sources} {preview} />
				</div>
			{/if}
			{#if browsing && speakers}
				<section class="stack">
					<h3 class="title-row">Room targets</h3>
					{#each roomTargets as entry (entry.id)}
						<EntryRow {entry} {library} {sources} onhover={() => preview.hoverEntry(entry)} />
					{/each}
					<p class="note">Drop a mic measurement on the graph to EQ it toward a room target. REW exports work, as does any text file of frequency and dB.</p>
				</section>
			{/if}
			{#each sections as section (section.kind)}
				<section class="stack">
					<h3 class="title-row">{section.label}</h3>
					{#each section.entries as entry (entry.id)}
						<EntryRow {entry} {library} {sources} onhover={() => preview.hoverEntry(entry)} />
					{/each}
				</section>
			{/each}
			{#if nothing}
				<p class="note">Nothing matches "{query.trim()}".</p>
			{/if}
		</div>
	{/if}
</aside>
<AddGearPopover bind:open={addingGear} anchor={addGearButton} control={gear} {library} {sources} />

<style>
	h2,
	h3 {
		margin: 0;
	}
	.title-row h2 {
		font: inherit;
	}
	/* My files' and My gear's add button spans the panel under the tabs, like a row. */
	.add {
		width: 100%;
		justify-content: center;
	}
	/* It sits a gap under the tabs, not a group, so it reads as part of the tab it adds to. */
	.add,
	.side-panel > :global(.add-file) {
		margin-top: calc(var(--gap) - var(--group));
	}
	/* The list scrolls between the search and the button under it. */
	.results {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	/* Its rows carry their own space inside them, so the list sits a gap under the search, not
	   a group: the brands read as part of the same column. */
	.results {
		margin-top: calc(var(--gap) - var(--group));
	}
	.groups {
		display: flex;
		flex-direction: column;
		gap: var(--group);
	}
	/* .stack would show it while a search hides it. */
	.browse[hidden] {
		display: none;
	}
</style>
