<script lang="ts">
	// Adding gear. Before any typing it lists your files and the curves on the graph, the way EQ's
	// headphone picker does. A search narrows those and finds products of every kind in the
	// database. You can also upload a file, which is saved to My files too, or add gear by name with
	// no curve, to EQ by hand.
	import SearchField from '../ui/SearchField.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { productName, type ProductSummary } from '../../lib/database.svelte';
	import { curveFromFiles, CURVE_FILE_TYPES } from '../../lib/loading';
	import type { MyFile } from '../../lib/myFiles.svelte';
	import { fileIdOf } from '../../lib/origin';
	import { searchText } from '../../lib/searchText';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { open = $bindable(false), anchor, control, library, sources }: { open?: boolean; anchor: Element | null; control: GearControl; library: Library; sources: Sources } = $props();

	const WIDTH = 400;
	const MOST_RESULTS = 8;
	const KIND_LABELS: Record<DeviceMode, string> = Object.fromEntries(DEVICE_MODE_CHOICES.map((choice) => [choice.value, choice.label])) as Record<DeviceMode, string>;
	const KIND_CHOICES = (['headphones', 'iem', 'speakers'] as DeviceMode[]).map((value) => ({ value, label: KIND_LABELS[value] }));

	let naming = $state(false);
	let query = $state('');
	let name = $state('');
	let mode = $state<DeviceMode>(deviceMode.current);
	let problem = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);

	const ready = $derived(sources.database.status === 'ready');
	const text = $derived(searchText(query).trim());
	const matches = (name: string) => text === '' || searchText(name).includes(text);
	/** Your files that could be gear: not targets, and not gear already. */
	const files = $derived(sources.myFiles.files.filter((file) => !file.target && !control.owns({ file: file.id }) && matches(file.name)));
	/** Curves on the graph that could be gear. Your files are listed above, so they're left out. */
	const onGraph = $derived(
		library.items.filter((item): item is LibraryItem & { kind: 'curve' } => item.kind === 'curve' && !item.target && item.id !== library.eq.targetId && fileIdOf(item.origin) === null && !control.gear.ofCurve(item.id) && matches(item.name)),
	);
	const products = $derived<ProductSummary[]>(ready && text ? sources.database.search(query.trim(), MOST_RESULTS) : []);
	const nothing = $derived(files.length === 0 && onGraph.length === 0 && products.length === 0);

	// Each opening starts at the search.
	$effect(() => {
		if (!open) return;
		naming = false;
		query = '';
		problem = '';
	});

	function adding(work: () => unknown) {
		open = false;
		void work();
	}

	async function upload(picked: FileList | null) {
		if (!picked || picked.length === 0) return;
		problem = '';
		try {
			const file = sources.myFiles.add(await curveFromFiles(picked), 'file');
			adding(() => control.addFile(file));
		} catch (error) {
			problem = error instanceof Error ? error.message : String(error);
		}
	}

	function startNaming() {
		naming = true;
		name = query.trim();
		mode = deviceMode.current;
	}

	/** Focused once the popover is up, since it isn't shown yet when its fields mount. */
	function focus(node: HTMLInputElement) {
		setTimeout(() => node.focus());
	}
</script>

{#snippet fileRow(file: MyFile)}
	<button class="list-row" onclick={() => adding(() => control.addFile(file))}>
		<Icon name={file.origin === 'measured' ? 'microphone' : file.origin === 'digitized' ? 'trace' : 'file'} size={15} />
		<span class="label">{file.name}</span>
	</button>
{/snippet}

<Popover bind:open {anchor} side="right" label="Add gear" title={naming ? 'Add gear with no curve' : 'Add gear'} width={WIDTH}>
	{#if !naming}
		<SearchField bind:query placeholder="Search the database and your files" label="Search for your gear" shortcut={false} autofocus />
		<div class="results stack">
			{#if files.length > 0}
				<span class="caption-row">My files</span>
				{#each files as file (file.id)}{@render fileRow(file)}{/each}
			{/if}
			{#if onGraph.length > 0}
				<span class="caption-row">On the graph</span>
				{#each onGraph as item (item.id)}
					<button class="list-row" onclick={() => adding(() => control.addFromGraph(item, false))}>
						<Swatch color={library.colorOf(item)} />
						<span class="label">{item.name}</span>
					</button>
				{/each}
			{/if}
			{#if products.length > 0}
				<span class="caption-row">Database</span>
				{#each products as product (product.product)}
					{@const owned = control.owns({ product: product.product })}
					<button class="list-row" disabled={owned} onclick={() => adding(() => control.addProduct(product))}>
						<Icon name={MODE_WORDS[product.category].icon} device size={16} />
						<span class="label">{productName(product)}</span>
						<span class="quiet end">{owned ? 'In my gear' : KIND_LABELS[product.category]}</span>
					</button>
				{/each}
			{/if}
			{#if text && !ready}
				<p class="note">The measurement database is still loading.</p>
			{:else if nothing}
				<p class="note">{text ? `Nothing matches "${query.trim()}".` : 'Search for your headphones, in-ears or speakers.'}</p>
			{/if}
		</div>
		<div class="stack">
			<button class="list-row other" onclick={() => fileInput?.click()}><Icon name="upload" size={15} /><span class="label">Upload a measurement file</span></button>
			<button class="list-row other" onclick={startNaming}><Icon name="sliders" size={15} /><span class="label">No curve, I'll EQ it by hand</span></button>
			{#if problem}<p class="note problem">{problem}</p>{/if}
		</div>
		<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={(event) => void upload(event.currentTarget.files)} />
	{:else}
		<div class="stack">
			<label class="caption-row" for="gear-name">Name</label>
			<input id="gear-name" class="field-box" placeholder="My headphones" spellcheck="false" autocomplete="off" bind:value={name} {@attach focus} onkeydown={(event) => event.key === 'Enter' && name.trim() && adding(() => control.addNamed(name.trim(), mode))} />
		</div>
		<div class="stack">
			<span class="caption-row">Kind</span>
			<Segmented value={mode} choices={KIND_CHOICES} label="Kind" onchange={(value: DeviceMode) => (mode = value)} />
		</div>
		<div class="inline">
			<button class="control quiet end" onclick={() => (naming = false)}>Back</button>
			<button class="control" disabled={!name.trim()} onclick={() => adding(() => control.addNamed(name.trim(), mode))}>Add</button>
		</div>
	{/if}
</Popover>

<style>
	#gear-name {
		width: 100%;
	}
	/* A long list scrolls, so the upload and by-hand rows stay in view under it. */
	.results {
		max-height: 320px;
		overflow-y: auto;
	}
	.list-row :global(svg) {
		flex: none;
		color: var(--text-quiet);
	}
	.quiet {
		flex: none;
		color: var(--text-quiet);
		font-size: var(--size-small);
		white-space: nowrap;
	}
	.other {
		color: var(--text-quiet);
	}
	.other:hover {
		color: var(--text-main);
	}
</style>
