<script lang="ts">
	// Adding gear. The search finds products of every kind in the measurement database, and
	// picking one adds it. Gear that isn't in the database is added by name, with a curve from a
	// file, one to measure, or none yet.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import { DEVICE_MODE_CHOICES, deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import { productName, type ProductSummary } from '../../lib/database.svelte';
	import { curveFromFiles, type LoadedCurve } from '../../lib/loading';
	import { plural } from '../../lib/numberText';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { open = $bindable(false), anchor, control, sources, onmeasure }: { open?: boolean; anchor: Element | null; control: GearControl; sources: Sources; onmeasure: () => void } = $props();

	type Step = 'search' | 'named';
	type CurveChoice = 'file' | 'measure' | 'none';
	const WIDTH = 400;
	const MOST_RESULTS = 6;
	const KIND_LABELS: Record<DeviceMode, string> = Object.fromEntries(DEVICE_MODE_CHOICES.map((choice) => [choice.value, choice.label])) as Record<DeviceMode, string>;
	const KIND_CHOICES = (['headphones', 'iem', 'speakers'] as DeviceMode[]).map((value) => ({ value, label: KIND_LABELS[value] }));
	const CURVE_CHOICES: { value: CurveChoice; icon: 'file' | 'microphone' | 'sliders'; label: string; detail: string }[] = [
		{ value: 'file', icon: 'file', label: 'From a measurement file', detail: 'REW, squig.link or any text of frequency and dB' },
		{ value: 'measure', icon: 'microphone', label: 'Measure it', detail: 'Opens Measure, with your mic' },
		{ value: 'none', icon: 'sliders', label: 'None yet', detail: 'EQ it by hand, with no curve to fit' },
	];

	let step = $state<Step>('search');
	let query = $state('');
	let name = $state('');
	let mode = $state<DeviceMode>(deviceMode.current);
	let curveChoice = $state<CurveChoice>('file');
	let loaded = $state.raw<LoadedCurve | null>(null);
	let fileName = $state('');
	let problem = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);

	const ready = $derived(sources.database.status === 'ready');
	const results = $derived<ProductSummary[]>(ready && query.trim() ? sources.database.search(query.trim(), MOST_RESULTS) : []);
	const canAdd = $derived(name.trim() !== '' && (curveChoice !== 'file' || loaded !== null));

	// Each opening starts at the search.
	$effect(() => {
		if (!open) return;
		step = 'search';
		query = '';
		problem = '';
	});

	function startNamed(choice: CurveChoice) {
		step = 'named';
		name = query.trim();
		mode = deviceMode.current;
		curveChoice = choice;
		loaded = null;
		fileName = '';
	}

	async function pickProduct(product: ProductSummary) {
		open = false;
		await control.addProduct(product);
	}

	async function chooseFile(files: FileList | null) {
		if (!files || files.length === 0) return;
		problem = '';
		try {
			loaded = await curveFromFiles(files);
			fileName = files[0].name;
			if (!name.trim()) name = loaded.curve.meta.name || files[0].name.replace(/\.[^.]+$/, '');
		} catch (error) {
			problem = error instanceof Error ? error.message : String(error);
		}
	}

	async function addNamed() {
		if (!canAdd) return;
		open = false;
		await control.addNamed(name.trim(), mode, curveChoice === 'file' ? loaded : null);
		if (curveChoice === 'measure') onmeasure();
	}

	function focus(node: HTMLInputElement) {
		node.focus();
	}
</script>

<Popover bind:open {anchor} side="below" label="Add your gear" width={WIDTH}>
	{#if step === 'search'}
		<h3 class="title">Add your gear</h3>
		<input class="field-box" type="search" placeholder="Search every kind of product" spellcheck="false" autocomplete="off" bind:value={query} {@attach focus} />
		{#if !ready}
			<p class="note">The measurement database is still loading.</p>
		{/if}
		<div class="rows">
			{#each results as product (product.product)}
				<button class="row" onclick={() => void pickProduct(product)}>
					<Icon name={MODE_WORDS[product.category].icon} device size={16} />
					<span class="name">{productName(product)}</span>
					<span class="quiet">{plural(product.measurements, 'measurement')}</span>
					<span class="kind">{KIND_LABELS[product.category]}</span>
				</button>
			{/each}
		</div>
		<div class="rule"></div>
		<div class="rows">
			<button class="row other" onclick={() => startNamed('none')}><Icon name="plus" size={15} />Not in the database? Add it by name</button>
			<button class="row other" onclick={() => startNamed('file')}><Icon name="file" size={15} />Add it from a measurement file</button>
		</div>
		<p class="note">Your gear is saved in this browser, so it's here next time.</p>
	{:else}
		<h3 class="title">Add gear by name</h3>
		<label class="label" for="gear-name">Name</label>
		<input id="gear-name" class="field-box" placeholder="My headphones" spellcheck="false" autocomplete="off" bind:value={name} {@attach focus} />
		<span class="label">Kind</span>
		<Segmented value={mode} choices={KIND_CHOICES} label="Kind" onchange={(value: DeviceMode) => (mode = value)} />
		<span class="label">Its curve</span>
		<div class="choices">
			{#each CURVE_CHOICES as choice (choice.value)}
				<button class="choice" class:picked={curveChoice === choice.value} aria-pressed={curveChoice === choice.value} onclick={() => (curveChoice = choice.value)}>
					<Icon name={choice.icon} size={16} />
					<span>
						<span class="choice-label">{choice.label}</span>
						<span class="detail">{choice.value === 'file' && fileName ? fileName : choice.detail}</span>
					</span>
				</button>
			{/each}
		</div>
		{#if problem}<p class="note problem">{problem}</p>{/if}
		<input bind:this={fileInput} type="file" hidden onchange={(event) => void chooseFile(event.currentTarget.files)} />
		<div class="buttons">
			<button class="text-button" onclick={() => (step = 'search')}>Back</button>
			{#if curveChoice === 'file' && !loaded}
				<button class="main-button" onclick={() => fileInput?.click()}>Choose file</button>
			{:else}
				<button class="main-button" disabled={!canAdd} onclick={() => void addNamed()}>Add</button>
			{/if}
		</div>
	{/if}
</Popover>

<style>
	.title {
		margin: 0 0 10px;
		font-size: var(--size-heading);
	}
	.field-box {
		width: 100%;
		box-sizing: border-box;
	}
	.rows {
		display: flex;
		flex-direction: column;
		margin: 6px -6px 0;
	}
	.row {
		height: 32px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-main);
		text-align: left;
		white-space: nowrap;
	}
	.row:hover {
		background: var(--surface-hover);
	}
	.row :global(svg) {
		flex: none;
		color: var(--text-quiet);
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.quiet {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.kind {
		margin-left: auto;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.other {
		color: var(--text-quiet);
	}
	.other:hover {
		color: var(--text-main);
	}
	.rule {
		height: 1px;
		margin: 6px 0 0;
		background: var(--line-soft);
	}
	.note {
		margin: 8px 0 0;
	}
	.label {
		display: block;
		margin: 12px 0 6px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.choice {
		display: flex;
		gap: 10px;
		padding: 8px 10px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		background: none;
		color: var(--text-quiet);
		text-align: left;
	}
	.choice.picked {
		border-color: var(--accent);
		background: var(--surface-hover);
	}
	.choice.picked :global(svg) {
		color: var(--accent);
	}
	.choice-label {
		display: block;
		color: var(--text-main);
	}
	.detail {
		display: block;
		margin-top: 2px;
		font-size: var(--size-small);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
		margin-top: 12px;
	}
</style>
