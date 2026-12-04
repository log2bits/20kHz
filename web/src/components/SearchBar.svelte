<script lang="ts">
	import { entryDetail, KIND_LABELS, search, type CatalogEntry, type EntryKind } from '../lib/catalog';
	import type { Library } from '../lib/library.svelte';

	let { library }: { library: Library } = $props();

	const CURVE_FILES = '.txt,.csv,.json,.tsv,.dat,text/*';
	const MAX_RESULTS = 40;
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
	let open = $state(false);
	let active = $state(0);
	let root = $state<HTMLDivElement | null>(null);
	let input = $state<HTMLInputElement | null>(null);

	const results = $derived(search(library.catalog, query, kind).slice(0, MAX_RESULTS));
	const hasMeasurements = $derived(library.catalog.some((entry) => entry.kind === 'measurement'));

	$effect(() => {
		// A new query or filter starts from the top result.
		void query;
		void kind;
		active = 0;
	});

	function add(entry: CatalogEntry | undefined) {
		if (!entry || library.isAdded(entry)) return;
		library.addEntry(entry);
	}

	function key(event: KeyboardEvent) {
		if (event.key === 'Escape') return;
		if (!open) open = true;
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step) {
			event.preventDefault();
			active = Math.max(0, Math.min(results.length - 1, active + step));
			document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter') {
			event.preventDefault();
			add(results[active]);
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
		library.addFiles(files);
		open = false;
	}
</script>

<svelte:window onkeydown={globalKey} />

<div class="search" bind:this={root} onfocusout={focusOut}>
	<div class="bar" class:open>
		<input
			bind:this={input}
			bind:value={query}
			type="search"
			placeholder="Search headphones, targets and more"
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
		<label class="upload" title="Your own measurement file. Pick two for left and right. You can also drop files on the page.">
			<span>Upload</span>
			<input type="file" accept={CURVE_FILES} multiple onchange={upload} />
		</label>
	</div>
	{#if open}
		<div class="results">
			<div class="kinds" role="group" aria-label="Show only">
				{#each KIND_FILTERS as [option, label] (label)}
					<button class:active={kind === option} aria-pressed={kind === option} onclick={() => {
							kind = option;
							input?.focus();
						}}>{label}</button>
				{/each}
			</div>
			<ul id={listId} role="listbox" aria-label="Results">
				{#each results as entry, index (entry.id)}
					{@const added = library.isAdded(entry)}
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
						onclick={() => add(entry)}
						onpointerenter={() => (active = index)}
					>
						<div class="line">
							<span class="kind">{KIND_LABELS[entry.kind]}</span>
							<span class="name">{entry.name}</span>
							{#if library.loading.includes(entry.id)}
								<span class="state">Loading...</span>
							{:else if added}
								<span class="state">On the graph</span>
							{/if}
						</div>
						<div class="detail">{entryDetail(entry)}</div>
					</li>
				{/each}
			</ul>
			{#if results.length === 0}
				<p class="note">Nothing matches "{query}".</p>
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
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--raised);
	}
	.bar:focus-within {
		border-color: var(--after);
	}
	.bar input[type='search'] {
		flex: 1;
		min-width: 0;
		border: none;
		background: transparent;
		padding: 7px 12px;
		font-size: 14px;
		color: var(--text);
		outline: none;
	}
	.upload {
		position: relative;
		flex: none;
		display: flex;
		align-items: center;
		padding: 0 12px;
		border-left: 1px solid var(--border);
		color: var(--text-secondary);
		font-size: 13px;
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
		font-size: 12px;
		padding: 2px 10px;
		background: transparent;
		color: var(--text-secondary);
	}
	.kinds button.active {
		background: var(--selected);
		border-color: var(--after);
		color: var(--text);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		padding: 6px 8px;
		border-radius: 4px;
		cursor: pointer;
	}
	li.active {
		background: var(--selected);
	}
	li.added {
		cursor: default;
	}
	.line {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}
	.kind {
		flex: none;
		width: 84px;
		font-size: 11px;
		color: var(--muted);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text);
	}
	li.added .name {
		color: var(--text-secondary);
	}
	.state {
		flex: none;
		font-size: 11px;
		color: var(--after);
	}
	.detail {
		margin-left: 92px;
		font-size: 11.5px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.note {
		margin: 6px 8px;
		font-size: 12px;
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
		font-size: 13px;
		color: var(--text);
	}
	.upload-row:hover {
		background: var(--selected);
	}
	.upload-row .muted {
		font-size: 11.5px;
	}
	@media (max-width: 800px) {
		.kind {
			width: auto;
		}
		.detail {
			margin-left: 0;
		}
	}
</style>
