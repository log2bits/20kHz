<script lang="ts">
	// The one place to add curves. Search the database, targets, bounds and DF curves, open a
	// product to pick its measurements, or add your own from the row at the bottom.
	import Icon from '../../ui/Icon.svelte';
	import Segmented from '../../ui/Segmented.svelte';
	import FileButton from '../../ui/FileButton.svelte';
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

	let { library, sources }: { library: Library; sources: Sources } = $props();

	const MAX_RESULTS = 40;
	const MAX_PRODUCTS = 30;
	/** With nothing typed, each kind shows this many, then a row that lists the rest. */
	const OVERVIEW_PER_KIND = 5;
	/** A long list loads this many more rows when scrolled near its end. */
	const PAGE_SIZE = 60;
	const LOAD_MORE_WITHIN_PX = 200;
	const ALL = 'all';
	const KIND_CHOICES: { value: EntryKind | typeof ALL; label: string }[] = [
		{ value: ALL, label: 'All' },
		{ value: 'measurement', label: 'Headphones' },
		{ value: 'target', label: 'Targets' },
		{ value: 'bounds', label: 'Bounds' },
		{ value: 'compensation', label: 'DF' },
	];
	const KIND_PLURALS: Record<EntryKind, string> = { measurement: 'headphones and IEMs', target: 'targets', bounds: 'bounds', compensation: 'DF curves' };
	const listId = `${SEARCH_INPUT_ID}-results`;

	let query = $state('');
	let kind = $state<EntryKind | null>(null);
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
		| { type: 'more'; id: string; kind: EntryKind; count: number };

	let shownCount = $state(PAGE_SIZE);
	const database = $derived(sources.database);
	const productRow = (product: ProductSummary): Result => ({ type: 'product', id: `product-${product.product}`, product });
	const entryRow = (entry: CatalogEntry): Result => ({ type: 'entry', id: entry.id, entry });

	/** With nothing typed and no kind picked, a few of each kind. */
	function overview(): Result[] {
		const rows: Result[] = database.search('', OVERVIEW_PER_KIND).map(productRow);
		const productCount = database.totals?.products ?? 0;
		if (productCount > OVERVIEW_PER_KIND) rows.push({ type: 'more', id: 'more-measurement', kind: 'measurement', count: productCount });
		for (const entryKind of ['target', 'bounds', 'compensation'] as EntryKind[]) {
			const entries = search(sources.searchEntries, '', entryKind);
			rows.push(...entries.slice(0, OVERVIEW_PER_KIND).map(entryRow));
			if (entries.length > OVERVIEW_PER_KIND) rows.push({ type: 'more', id: `more-${entryKind}`, kind: entryKind, count: entries.length });
		}
		return rows;
	}

	const results = $derived.by((): Result[] => {
		if (!query.trim() && kind === null) return overview();
		const productLimit = kind === 'measurement' ? shownCount : MAX_PRODUCTS;
		const text = searchText(query);
		const products = kind === null || kind === 'measurement' ? database.search(text, productLimit) : [];
		const entryLimit = kind === null ? MAX_RESULTS : shownCount;
		return [...products.map(productRow), ...search(sources.searchEntries, text, kind).slice(0, entryLimit).map(entryRow)];
	});

	const placeholder = $derived(database.totals ? `Search ${database.totals.products.toLocaleString('en-US')} headphones, targets...` : 'Search headphones, targets and more');
	const hasMeasurements = $derived(database.status === 'ready' || sources.searchEntries.some((entry) => entry.kind === 'measurement'));

	$effect(() => {
		// A new query or filter starts from the top result.
		void query;
		void kind;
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
		else if (result.type === 'more') kind = result.kind;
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

	function pickKind(next: string) {
		kind = next === ALL ? null : (next as EntryKind);
		input?.focus();
	}

	function upload(files: File[]) {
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
					<Segmented label="Show only" stretch choices={KIND_CHOICES} value={kind ?? ALL} onchange={pickKind} />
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
								<span class="name">All {result.count.toLocaleString('en-US')} {KIND_PLURALS[result.kind]}</span>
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
				<FileButton label="File" accept={CURVE_FILE_TYPES} multiple title="Your own measurement. Pick two for left and right. Dropping files on the page works too." onfiles={upload} />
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
		background: var(--background-a);
		--field: var(--background-b);
	}
	.kinds {
		display: grid;
		border-bottom: 1px solid var(--line);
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
