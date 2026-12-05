<script lang="ts">
	import ProductView from './ProductView.svelte';
	import { entryDetail, KIND_LABELS, search, type CatalogEntry, type EntryKind } from '../lib/catalog';
	import { searchText } from '../lib/searchText';
	import { CATEGORY_LABELS, productName, type ProductSummary } from '../lib/database.svelte';
	import type { Library } from '../lib/library.svelte';
	import type { Sources } from '../lib/sources.svelte';

	let { library, sources }: { library: Library; sources: Sources } = $props();

	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';
	const MAX_RESULTS = 40;
	const MAX_PRODUCTS = 30;
	/** With nothing typed, each kind shows this many, then a row that lists the rest. */
	const OVERVIEW_PER_KIND = 5;
	/** A long list loads this many more rows when scrolled near its end. */
	const PAGE_SIZE = 60;
	const LOAD_MORE_WITHIN_PX = 200;
	const KIND_FILTERS: [EntryKind | null, string][] = [
		[null, 'All'],
		['measurement', 'Measurements'],
		['target', 'Targets'],
		['bounds', 'Bounds'],
		['compensation', 'DF curves'],
	];
	const uid = $props.id();
	const listId = `search-results-${uid}`;

	let query = $state('');
	let kind = $state<EntryKind | null>(null);
	/** A database product opened from the results. */
	let openProduct = $state<number | null>(null);
	let open = $state(false);
	let active = $state(0);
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
	const KIND_PLURALS: Record<EntryKind, string> = { measurement: 'headphones and IEMs', target: 'targets', bounds: 'bounds', compensation: 'DF curves' };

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

	function loadMoreNearEnd(event: Event & { currentTarget: HTMLElement }) {
		const list = event.currentTarget;
		if (list.scrollHeight - list.scrollTop - list.clientHeight < LOAD_MORE_WITHIN_PX) shownCount += PAGE_SIZE;
	}
	const placeholder = $derived(
		database.totals ? `Search ${database.totals.products.toLocaleString('en-US')} headphones, targets...` : 'Search headphones, targets and more',
	);
	const hasMeasurements = $derived(database.status === 'ready' || sources.searchEntries.some((entry) => entry.kind === 'measurement'));

	$effect(() => {
		// A new query or filter starts from the top result.
		void query;
		void kind;
		active = 0;
		shownCount = PAGE_SIZE;
		openProduct = null;
	});

	function choose(result: Result | undefined) {
		if (!result) return;
		if (result.type === 'product') {
			openProduct = result.product.product;
			return;
		}
		if (result.type === 'more') {
			kind = result.kind;
			return;
		}
		if (library.isAdded(result.entry.id)) return;
		sources.addEntry(result.entry);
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

	/** "/" anywhere outside a text field jumps to the search, like on most sites. Escape
	 *  closes it from the field or a filter button. */
	function globalKey(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (event.key === 'Escape' && root?.contains(target)) {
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

	function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		sources.addFiles(files);
		open = false;
	}
</script>

<svelte:window onkeydown={globalKey} />

<div class="search" bind:this={root} onfocusout={focusOut}>
	<div class="bar" class:open>
		<svg class="glass" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" /></svg>
		<input
			bind:this={input}
			bind:value={query}
			type="search"
			placeholder={placeholder}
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
		<label class="upload" title="Your own measurement file. Pick two for left and right. You can also drop files on the page.">
			<span>Upload</span>
			<input type="file" accept={CURVE_FILES} multiple onchange={upload} />
		</label>
	</div>
	{#if open}
		<div class="results" onscroll={loadMoreNearEnd}>
			{#if openProduct !== null}
				<ProductView {library} {sources} product={openProduct} onback={() => {
						openProduct = null;
						input?.focus();
					}} />
			{:else}
			<div class="kinds" role="group" aria-label="Show only">
				{#each KIND_FILTERS as [option, label] (label)}
					<button class:active={kind === option} aria-pressed={kind === option} onclick={() => {
							kind = option;
							input?.focus();
						}}>{label}</button>
				{/each}
			</div>
			<ul id={listId} role="listbox" aria-label="Results">
				{#each results as result, index (result.id)}
					{#if result.type === 'product'}
						{@const product = result.product}
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id="{listId}-{index}"
							role="option"
							aria-selected={index === active}
							class:active={index === active}
							onmousedown={(event) => event.preventDefault()}
							onclick={() => choose(result)}
							onpointerenter={() => (active = index)}
						>
							<div class="line">
								<span class="kind">{CATEGORY_LABELS[product.category]}</span>
								<span class="name">{productName(product)}</span>
								<span class="count">{product.measurements}</span>
							</div>
							<div class="detail">{product.measurements === 1 ? '1 measurement' : `${product.measurements} measurements`}, pick one to add</div>
						</li>
					{:else if result.type === 'more'}
						<!-- svelte-ignore a11y_click_events_have_key_events -->
						<li
							id="{listId}-{index}"
							role="option"
							aria-selected={index === active}
							class="more"
							class:active={index === active}
							onmousedown={(event) => event.preventDefault()}
							onclick={() => choose(result)}
							onpointerenter={() => (active = index)}
						>
							All {result.count.toLocaleString()} {KIND_PLURALS[result.kind]}
						</li>
					{:else}
					{@const entry = result.entry}
					{@const added = library.isAdded(entry.id)}
					<!-- The keys are handled by the search field, which points at the active option. -->
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<li
						id="{listId}-{index}"
						role="option"
						aria-selected={index === active}
						aria-disabled={added}
						class:active={index === active}
						class:added
						onmousedown={(event) => event.preventDefault()}
						onclick={() => choose(result)}
						onpointerenter={() => (active = index)}
					>
						<div class="line">
							<span class="kind">{KIND_LABELS[entry.kind]}</span>
							<span class="name">{entry.name}</span>
							{#if sources.loading.includes(entry.id)}
								<span class="state">Loading...</span>
							{:else if added}
								<span class="state">On the graph</span>
							{/if}
						</div>
						<div class="detail">{entryDetail(entry)}</div>
					</li>
					{/if}
				{/each}
			</ul>
			{#if results.length === 0}
				<p class="note">Nothing matches "{query}".</p>
			{/if}
			{#if database.totals && !query.trim() && kind === null}
				<p class="note">
					Type to search all {database.totals.products.toLocaleString()} headphones and IEMs, with {database.totals.measurements.toLocaleString()} measurements from
					{database.totals.measurers} measurers. Every curve links back to where it was published.
				</p>
			{/if}
			{#if database.status === 'error'}
				<p class="note">The headphone database didn't load: {database.error}</p>
			{/if}
			{#if !hasMeasurements}
				<p class="note">
					The headphone database isn't filled in yet. It only takes curves from measurers who say yes, with credit on every one. Until then, upload your own file.
				</p>
			{/if}
			<label class="upload-row">
				<span>Upload your own file</span>
				<span class="muted">One file, or two for left and right. Most formats work.</span>
				<input type="file" accept={CURVE_FILES} multiple onchange={upload} />
			</label>
			{/if}
		</div>
	{/if}
</div>

<style>
	.search {
		position: relative;
		min-width: 0;
	}
	.bar {
		display: flex;
		align-items: center;
		height: var(--control-height);
		padding-left: 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--panel);
	}
	.bar:focus-within {
		border-color: var(--accent);
	}
	.glass {
		flex: none;
		width: 12px;
		height: 12px;
		fill: none;
		stroke: var(--faint);
		stroke-width: 1.8;
		stroke-linecap: round;
	}
	kbd {
		flex: none;
		margin-right: 6px;
		padding: 0 5px;
		border-radius: var(--radius-small);
		background: var(--grid);
		color: var(--muted);
		font: inherit;
		font-size: var(--text-small);
	}
	.bar input[type='search'] {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: none;
		background: transparent;
		padding: 0 8px;
		font-size: var(--text-body);
		color: var(--text);
		outline: none;
	}
	.upload {
		position: relative;
		flex: none;
		display: flex;
		align-items: center;
		align-self: stretch;
		padding: 0 8px;
		border-left: 1px solid var(--border);
		border-radius: 0 var(--radius) var(--radius) 0;
		color: var(--muted);
		font-size: var(--text-body);
		cursor: pointer;
	}
	.upload:hover {
		color: var(--text);
		background: var(--selected);
	}
	.upload input,
	.upload-row input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.results {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 20;
		max-height: min(70vh, 520px);
		overflow-y: auto;
		background: var(--panel);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.3);
		padding: 6px;
	}
	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 2px 2px 6px;
	}
	.kinds button {
		font-size: var(--text-detail);
		padding: 2px 10px;
		background: transparent;
		color: var(--text-secondary);
	}
	.kinds button.active {
		background: var(--selected);
		border-color: var(--after);
		color: var(--text);
	}
	/* The kind column is as wide as the longest kind in the list, and every row lines up to it. */
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr) auto;
		column-gap: 8px;
	}
	li {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: baseline;
		padding: 6px 8px;
		border-radius: var(--radius-small);
		cursor: pointer;
	}
	li.active {
		background: var(--selected);
	}
	li.more {
		display: block;
		font-size: var(--text-detail);
		color: var(--after);
		margin-bottom: 6px;
	}
	li.added {
		cursor: default;
	}
	.line {
		display: contents;
	}
	.kind {
		font-size: var(--text-small);
		color: var(--muted);
	}
	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
	}
	li.added .name {
		color: var(--text-secondary);
	}
	.count {
		font-size: var(--text-small);
		color: var(--muted);
		font-family: var(--font-mono);
	}
	.state {
		font-size: var(--text-small);
		color: var(--after);
	}
	.detail {
		grid-column: 2 / -1;
		min-width: 0;
		font-size: var(--text-small);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note {
		margin: 6px 8px;
		font-size: var(--text-detail);
		color: var(--muted);
	}
	/* Stays in view at the bottom of a long list. */
	.upload-row {
		position: sticky;
		bottom: -6px;
		background: var(--panel);
		display: flex;
		flex-direction: column;
		margin-top: 4px;
		padding: 8px;
		border-top: 1px solid var(--grid);
		cursor: pointer;
		font-size: var(--text-body);
		color: var(--text);
	}
	.upload-row:hover {
		background: var(--selected);
	}
	.upload-row .muted {
		font-size: var(--text-small);
	}
</style>
