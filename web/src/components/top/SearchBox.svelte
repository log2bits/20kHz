<script lang="ts">
	// The one place to add curves. Search the database, targets, bounds and DF curves, open a
	// product to pick its measurements, or add your own from the row at the bottom.
	import Icon from '../../ui/Icon.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import ProductView from './ProductView.svelte';
	import BoundsPanel from './BoundsPanel.svelte';
	import { SEARCH_INPUT_ID } from './searchBox';
	import { entryDetail, KIND_LABELS, search, type CatalogEntry, type EntryKind } from '../../lib/catalog';
	import { searchText } from '../../lib/searchText';
	import { CATEGORY_LABELS, productName, type ProductSummary } from '../../lib/database.svelte';
	import { tagList } from '../../lib/expression';
	import type { Library } from '../../lib/library.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import type { Sources } from '../../lib/sources.svelte';
	import type { DeviceKind } from '../../lib/types';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	const MAX_RESULTS = 40;
	const MAX_PRODUCTS = 30;
	/** With nothing typed, each kind shows this many, then a row that lists the rest. */
	const OVERVIEW_PER_KIND = 5;
	/** A long list loads this many more rows when scrolled near its end. */
	const PAGE_SIZE = 60;
	const LOAD_MORE_WITHIN_PX = 200;
	const ALL = 'all';
	/** IEMs and headphones are measured and EQ'd differently, so they're searched apart. */
	type Filter = DeviceKind | Exclude<EntryKind, 'measurement'>;
	const DEVICE_KINDS: DeviceKind[] = ['iem', 'over_ear'];
	const FILTER_CHOICES: { value: Filter | typeof ALL; label: string }[] = [
		{ value: ALL, label: 'All' },
		{ value: 'iem', label: 'IEMs' },
		{ value: 'over_ear', label: 'Headphones' },
		{ value: 'target', label: 'Targets' },
		{ value: 'bounds', label: 'Bounds' },
		{ value: 'compensation', label: 'DF' },
	];
	const FILTER_PLURALS: Record<Filter, string> = { iem: 'IEMs', over_ear: 'headphones', target: 'targets', bounds: 'bounds', compensation: 'DF curves' };
	const isDeviceKind = (filter: Filter | null): filter is DeviceKind => DEVICE_KINDS.includes(filter as DeviceKind);
	const listId = `${SEARCH_INPUT_ID}-results`;

	let query = $state('');
	let filter = $state<Filter | null>(null);
	/** A database product opened from the results. */
	let openProduct = $state<number | null>(null);
	let open = $state(false);
	let active = $state(0);
	let showBounds = $state(false);
	let root = $state<HTMLDivElement | null>(null);
	let input = $state<HTMLInputElement | null>(null);

	/** Rows in the list. `more` lists every entry of one kind. */
	type Result =
		| { type: 'product'; id: string; product: ProductSummary }
		| { type: 'entry'; id: string; entry: CatalogEntry }
		| { type: 'more'; id: string; filter: Filter; count: number };

	let shownCount = $state(PAGE_SIZE);
	const database = $derived(sources.database);
	const productRow = (product: ProductSummary): Result => ({ type: 'product', id: `product-${product.product}`, product });
	const entryRow = (entry: CatalogEntry): Result => ({ type: 'entry', id: entry.id, entry });

	/** With nothing typed and nothing picked, a few of each. */
	function overview(): Result[] {
		const rows: Result[] = [];
		for (const deviceKind of DEVICE_KINDS) {
			rows.push(...database.search('', OVERVIEW_PER_KIND, deviceKind).map(productRow));
			const productCount = database.totals?.products_by_kind[deviceKind] ?? 0;
			if (productCount > OVERVIEW_PER_KIND) rows.push({ type: 'more', id: `more-${deviceKind}`, filter: deviceKind, count: productCount });
		}
		for (const entryKind of ['target', 'bounds', 'compensation'] as const) {
			const entries = search(sources.searchEntries, '', entryKind);
			rows.push(...entries.slice(0, OVERVIEW_PER_KIND).map(entryRow));
			if (entries.length > OVERVIEW_PER_KIND) rows.push({ type: 'more', id: `more-${entryKind}`, filter: entryKind, count: entries.length });
		}
		return rows;
	}

	/** Bundled measurements found by `text`, only of `deviceKind` when it's given. */
	function measurementEntries(text: string, deviceKind: DeviceKind | null): CatalogEntry[] {
		return search(sources.searchEntries, text, 'measurement').filter((entry) => deviceKind === null || (entry.deviceKind ?? 'over_ear') === deviceKind);
	}

	const results = $derived.by((): Result[] => {
		if (!query.trim() && filter === null) return overview();
		const text = searchText(query);
		if (isDeviceKind(filter)) {
			const products = database.search(text, shownCount, filter);
			return [...products.map(productRow), ...measurementEntries(text, filter).slice(0, shownCount).map(entryRow)];
		}
		if (filter !== null) return search(sources.searchEntries, text, filter).slice(0, shownCount).map(entryRow);
		return [...database.search(text, MAX_PRODUCTS).map(productRow), ...search(sources.searchEntries, text, null).slice(0, MAX_RESULTS).map(entryRow)];
	});

	const placeholder = $derived.by(() => {
		const counts = database.totals?.products_by_kind;
		if (!counts) return 'Search IEMs, headphones, targets and more';
		return `Search ${counts.iem.toLocaleString('en-US')} IEMs, ${counts.over_ear.toLocaleString('en-US')} headphones, targets...`;
	});
	const hasMeasurements = $derived(database.status === 'ready' || sources.searchEntries.some((entry) => entry.kind === 'measurement'));

	$effect(() => {
		// A new query or filter starts from the top result.
		void query;
		void filter;
		active = 0;
		shownCount = PAGE_SIZE;
		openProduct = null;
	});

	function loadMoreNearEnd(event: Event & { currentTarget: HTMLElement }) {
		const list = event.currentTarget;
		if (list.scrollHeight - list.scrollTop - list.clientHeight < LOAD_MORE_WITHIN_PX) shownCount += PAGE_SIZE;
	}

	function choose(result: Result | undefined) {
		if (!result) return;
		if (result.type === 'product') openProduct = result.product.product;
		else if (result.type === 'more') filter = result.filter;
		else if (!library.isAdded(result.entry.id)) sources.addEntry(result.entry);
	}

	function key(event: KeyboardEvent) {
		if (event.key === 'Escape') return;
		if (!open) open = true;
		if (openProduct !== null) return;
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step) {
			event.preventDefault();
			active = Math.max(0, Math.min(results.length - 1, active + step));
			document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter') {
			event.preventDefault();
			choose(results[active]);
		}
	}

	function focusOut(event: FocusEvent) {
		if (!root?.contains(event.relatedTarget as Node | null)) open = false;
	}

	/** "/" anywhere outside a text field jumps to the search, like on most sites. Escape backs
	 *  out of a product, then closes the results. */
	function globalKey(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (event.key === 'Escape' && root?.contains(target)) {
			event.preventDefault();
			if (openProduct !== null) {
				openProduct = null;
				input?.focus();
				return;
			}
			open = false;
			input?.blur();
			return;
		}
		if (event.key !== '/' || target.closest('input, textarea, select, [contenteditable]')) return;
		event.preventDefault();
		input?.focus();
	}

	function pickFilter(next: string) {
		filter = next === ALL ? null : (next as Filter);
		input?.focus();
	}

	/** Lives outside the dropdown. The file dialog takes focus off the page, which closes the
	 *  dropdown, and an input inside it would be gone before it could say what was picked. */
	let fileInput = $state<HTMLInputElement | null>(null);

	function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		open = false;
		sources.addFiles(files);
	}

	/** Starts an expression averaging the curves already in the list. */
	function addExpression() {
		open = false;
		const tags = library.items.filter((item) => item.kind === 'curve').map((item) => item.tag);
		library.addExpression(tags.length > 0 ? `avg(${tagList(tags)})` : '');
	}

	function addBounds() {
		open = false;
		showBounds = true;
	}
</script>

<svelte:window onkeydown={globalKey} />

<input bind:this={fileInput} class="file-input" type="file" accept={CURVE_FILE_TYPES} multiple aria-hidden="true" tabindex="-1" onchange={upload} />

<div class="search" bind:this={root} onfocusout={focusOut}>
	<label class="bar" class:open>
		<Icon name="search" size={13} />
		<input
			bind:this={input}
			bind:value={query}
			id={SEARCH_INPUT_ID}
			type="search"
			{placeholder}
			aria-label="Search the database"
			role="combobox"
			aria-expanded={open}
			aria-controls={listId}
			aria-activedescendant={open && results.length > 0 ? `${listId}-${active}` : undefined}
			autocomplete="off"
			spellcheck="false"
			onfocus={() => (open = true)}
			onclick={() => (open = true)}
			onkeydown={key}
		/>
		{#if !open}<kbd title="Press / to search">/</kbd>{/if}
	</label>

	{#if open}
		<!-- Clicks in the results keep focus in the search field, so they stay open. -->
		<div class="results" role="presentation" onmousedown={(event) => event.target instanceof HTMLInputElement || event.preventDefault()}>
			{#if openProduct !== null}
				<ProductView
					{library}
					{sources}
					product={openProduct}
					onback={() => {
						openProduct = null;
						input?.focus();
					}}
				/>
			{:else}
				<div class="kinds">
					<Segmented label="Show only" stretch choices={FILTER_CHOICES} value={filter ?? ALL} onchange={pickFilter} />
				</div>
				<ul id={listId} class="scroll-list list" role="listbox" aria-label="Results" onscroll={loadMoreNearEnd}>
					{#each results as result, index (result.id)}
						<!-- The keys are handled by the search field, which points at the active option. -->
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id="{listId}-{index}"
							role="option"
							aria-selected={index === active}
							aria-disabled={result.type === 'entry' && library.isAdded(result.entry.id)}
							class:active={index === active}
							class:more={result.type === 'more'}
							onclick={() => choose(result)}
							onpointerenter={() => (active = index)}
						>
							{#if result.type === 'product'}
								<span class="caps kind">{CATEGORY_LABELS[result.product.category]}</span>
								<span class="name">{productName(result.product)}</span>
								<span class="state">{result.product.measurements}</span>
								<span class="detail">{result.product.measurements === 1 ? '1 measurement' : `${result.product.measurements} measurements`}, pick one to add</span>
							{:else if result.type === 'more'}
								<span class="name">All {result.count.toLocaleString('en-US')} {FILTER_PLURALS[result.filter]}</span>
							{:else}
								{@const entry = result.entry}
								<span class="caps kind">{KIND_LABELS[entry.kind]}</span>
								<span class="name">{entry.name}</span>
								<span class="state">{sources.loading.includes(entry.id) ? 'Loading' : library.isAdded(entry.id) ? 'On the graph' : ''}</span>
								<span class="detail">{entryDetail(entry)}</span>
							{/if}
						</li>
					{/each}
				</ul>
				{#if results.length === 0}<p class="panel-note">Nothing matches "{query}".</p>{/if}
				{#if database.status === 'error'}<p class="panel-error">The headphone database didn't load: {database.error}</p>{/if}
				{#if !hasMeasurements}
					<p class="panel-note">The headphone database isn't filled in yet. It only takes curves from measurers who say yes, with credit on every one.</p>
				{/if}
			{/if}
			<div class="add-from">
				<span class="caps add-label">Add from</span>
				<button onclick={() => fileInput?.click()} title="Your own measurement. Pick two for left and right. Dropping files on the page works too.">File</button>
				<button onclick={addExpression} title="A curve made with math on the others, like avg(c1..c4)">Expression</button>
				<button onclick={addBounds} title="An upper and a lower curve, drawn as one band">Bounds</button>
			</div>
		</div>
	{/if}
</div>

<BoundsPanel {sources} anchor={root} bind:open={showBounds} />

<style>
	.search {
		position: relative;
		min-width: 0;
	}
	.bar {
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		height: var(--row);
		padding: 0 calc(var(--pad) - 1px);
		border: 1px solid var(--line);
		border-radius: var(--r);
		background: var(--field);
		color: var(--faint);
	}
	.bar:focus-within {
		border-color: var(--focus-border);
	}
	.bar input {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		border: none;
		background: transparent;
	}
	kbd {
		flex: none;
		padding: 0 5px;
		border: 1px solid var(--line);
		border-radius: 4px;
		font: inherit;
		font-size: var(--text-small);
		line-height: 14px;
	}
	/* Looks like a floating panel, hanging under the search box. */
	.results {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		right: 0;
		z-index: 15;
		display: flex;
		flex-direction: column;
		max-height: min(70vh, 560px);
		border: 1px solid var(--line);
		border-radius: var(--r-card);
		background: var(--background-b);
		box-shadow: var(--shadow-floating);
		font-size: var(--text-detail);
		overflow: hidden;
		--field: var(--background-c);
	}
	.kinds,
	.add-from {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-inline);
		padding: var(--pad);
		background: var(--header);
		--field: var(--header-field);
	}
	.kinds {
		display: grid;
		border-bottom: 1px solid var(--line);
	}
	.file-input {
		display: none;
	}
	.add-from {
		margin-top: auto;
		border-top: 1px solid var(--line);
	}
	.add-label {
		padding-left: var(--pad);
		color: var(--faint);
	}
	/* The kind column is as wide as the longest kind in the list, and every row lines up to it. */
	.list {
		flex: 1 1 auto;
		min-height: 0;
		list-style: none;
		margin: 0 0 0 var(--pad);
		padding-top: var(--pad);
		padding-bottom: var(--pad);
		padding-left: 0;
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr) auto;
		align-content: start;
		row-gap: 2px;
	}
	li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: baseline;
		row-gap: 0;
		column-gap: var(--space-inline);
		padding: 4px calc(var(--pad) - 1px);
		border: 1px solid transparent;
		border-radius: var(--r);
		line-height: var(--text-line);
		cursor: pointer;
	}
	li.active {
		border-color: var(--line);
		background: var(--field-hover);
	}
	li[aria-disabled='true'] {
		cursor: default;
	}
	.kind {
		color: var(--faint);
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	li.more .name {
		grid-column: 1 / -1;
		color: var(--accent);
	}
	li[aria-disabled='true'] .name {
		color: var(--muted);
	}
	.state {
		color: var(--faint);
		font-size: var(--text-small);
		font-variant-numeric: tabular-nums;
	}
	.detail {
		grid-column: 2 / -1;
		min-width: 0;
		color: var(--faint);
		font-size: var(--text-small);
		line-height: var(--text-small-line);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
