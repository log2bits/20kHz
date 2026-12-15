<script lang="ts">
	// One preset's settings, in a card beside its row past the panel's edge like the Library's,
	// shown while the row or card is under the pointer and kept once it's used. A preset aims at a target,
	// which Auto EQ fits toward, or is Manual, with the filters moved by hand. Each keeps its own
	// target and EQ software, so two presets of one headphone can aim at different sounds.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import HoverCard from '../ui/HoverCard.svelte';
	import SearchPicker, { type PickerGroup, type PickerAction } from '../ui/SearchPicker.svelte';
	import type { ChoiceGroup } from '../ui/Select.svelte';
	import { productName, type ProductSummary } from '../../lib/database.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { graphScale } from '../../lib/graphScale.svelte';
	import SoftwarePicker from './SoftwarePicker.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import { markClosingPress } from '../ui/pressDismiss';
	import { decibelText } from '../../lib/numberText';
	import { curveFromFiles } from '../../lib/loading';
	import { isIdle, type Studio } from '../../lib/studio.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let {
		open = $bindable(false),
		anchor,
		preset,
		editor,
		studio,
		setup,
		library,
		sources,
		goals,
		onexport,
		hover,
		pinned,
	}: {
		open?: boolean;
		anchor: Element | null;
		preset: Preset;
		editor: PresetEditor;
		studio: Studio;
		setup: Setup;
		library: Library;
		sources: Sources;
		goals: GoalChoices;
		/** The pointer coming and going, and the card being used, which keeps it. */
		hover: { enter: () => void; leave: () => void; use: () => void };
		/** Kept open once used, until a click outside it or Escape. */
		pinned: boolean;
		onexport: (anchor: HTMLElement) => void;
	} = $props();

	const WIDTH = 340;
	const canAddCurve = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	let card = $state<HTMLDivElement | null>(null);

	/** Kept, it closes on a click past it and its row, but not in a picker that opened from it. */
	function pointerDown(event: PointerEvent) {
		const target = event.target as Element | null;
		if (!open || !pinned || !target || card?.contains(target) || anchor?.contains(target) || target.closest('[data-popover]')) return;
		markClosingPress(event);
		open = false;
	}

	/** Escape closes a picker that opened from it first, then the card. */
	function keyDown(event: KeyboardEvent) {
		const inPicker = event.target instanceof Element && event.target.closest('[data-popover]');
		if (open && event.key === 'Escape' && !inPicker && !document.querySelector('[data-popover]')) open = false;
	}
	const MANUAL = 'manual';

	/** A new preset asks for its target, and a Manual one has none. */
	const targetValue = $derived(preset.target === undefined ? NOTHING : (library.eq.targetId ?? MANUAL));
	const PRODUCT = 'product:';
	/** Products found in the database, as headphones to sound like. */
	const FOUND_LIMIT = 12;
	const EVERY_PRODUCT = 100_000;
	const FILE = 'file:';
	const targetGroups = $derived.by((): PickerGroup[] => {
		const onGraph = goals.aimLines.filter((line) => line.id !== library.eq.measurementId);
		const fromCatalog = goals.targetChoices.find((choice): choice is ChoiceGroup => 'group' in choice && choice.group === 'Targets');
		// Files already on the graph are listed there. Your targets come before your measurements.
		const listedOnGraph = new Set(onGraph.map((line) => sources.fileOf(line)?.id));
		const files = sources.myFiles.files.filter((file) => !listedOnGraph.has(file.id) && !sources.fileOnGraph(file)).sort((a, b) => Number(b.target) - Number(a.target));
		return [
			{ group: 'No target', choices: [{ value: MANUAL, label: 'Manual', hint: 'No target. Move the filters by hand.' }] },
			{ group: 'On the graph', choices: onGraph.map((line) => ({ value: line.id, label: goals.kindNoted(line) })) },
			{ group: 'My files', choices: files.map((file) => ({ value: FILE + file.id, label: file.name })) },
			{ group: 'Targets', choices: (fromCatalog?.choices ?? []).map((choice) => ('group' in choice ? [] : [{ value: choice.value, label: choice.label }])).flat() },
		];
	});
	let found = new Map<number, ProductSummary>();
	/** Another headphone of this kind to sound like, from the whole database. In Preference, a
	 *  headphone can sound like an in-ear and the other way around, so both kinds are found. */
	function findProducts(text: string): PickerGroup[] {
		const database = sources.database;
		const kind = deviceMode.deviceKind;
		if (database.status !== 'ready' || !kind) return [];
		const acrossKinds = graphScale.versusPreference;
		// Nothing typed lists every product, most measured first, a page at a time.
		const products = database.search(text, text ? FOUND_LIMIT : EVERY_PRODUCT, acrossKinds ? null : kind);
		found = new Map(products.map((product) => [product.product, product]));
		const words = MODE_WORDS[deviceMode.current];
		const group = acrossKinds ? 'Sound like a headphone or in-ear' : `Sound like another ${words.product}`;
		return [{ group, choices: products.map((product) => ({ value: PRODUCT + product.product, label: productName(product), icon: MODE_WORDS[product.category].icon })) }];
	}
	const targetActions: PickerAction[] = [{ label: 'Add your own target file', icon: 'upload', run: () => fileInput?.click() }];
	const activeFilters = $derived(studio.heard?.filters.filter((filter) => !isIdle(filter)).length ?? 0);

	let renaming = $state(false);
	let nameInput = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);
	let exportButton = $state<HTMLButtonElement | null>(null);
	let problem = $state('');

	async function chooseTarget(value: string) {
		problem = '';
		if (value.startsWith(PRODUCT)) {
			const product = found.get(Number(value.slice(PRODUCT.length)));
			const item = product ? await sources.addProduct(product) : undefined;
			if (item) editor.aim(item.id);
			return;
		}
		if (value.startsWith(FILE)) {
			const file = sources.myFiles.find(value.slice(FILE.length));
			if (file) editor.aim(sources.addFile(file).id);
			return;
		}
		editor.aim(value === MANUAL ? null : await goals.targetIdOf(value));
	}

	async function chooseFile(files: FileList | null) {
		if (!files || files.length === 0) return;
		try {
			const source = await curveFromFiles(files);
			const file = sources.myFiles.add(source, 'file', { name: source.curve.meta.name || files[0].name.replace(/\.[^.]+$/, ''), target: true });
			const added = sources.addFile(file);
			editor.aim(added.id);
		} catch (error) {
			problem = error instanceof Error ? error.message : String(error);
		}
	}

	function startRename() {
		nameInput = preset.name;
		renaming = true;
	}

	function finishRename() {
		editor.rename(preset.id, nameInput);
		renaming = false;
	}

	function focus(node: HTMLInputElement) {
		node.select();
	}
</script>

<svelte:window onpointerdowncapture={pointerDown} onkeydown={keyDown} />

<HoverCard {open} anchor={anchor as HTMLElement | null} bind:element={card} interactive label="{preset.name}'s settings" width={WIDTH} onpointerenter={hover.enter} onpointerleave={hover.leave} onuse={hover.use}>
	<!-- Like the Library card's title: the name, then what can be done to it. -->
	<div class="title-row">
		{#if renaming}
			<input class="field-box name-input" aria-label="Preset name" bind:value={nameInput} {@attach focus} onblur={finishRename} onkeydown={(event) => event.key === 'Enter' && finishRename()} />
		{:else}
			<span class="label">{preset.name}</span>
		{/if}
		<span class="end inline">
			<button class="control quiet square" aria-label="Rename" title="Rename" onclick={startRename}><Icon name="pencil" size={14} /></button>
			<button class="control quiet square" aria-label="Duplicate" title="A copy to change without losing this one" onclick={() => editor.duplicate(preset.id)}><Icon name="copy" size={14} /></button>
			<button
				class="control quiet square"
				aria-label="Delete"
				title="Delete this preset"
				onclick={() => {
					// Closing lets go of the preset shown, so its id is taken first.
					const id = preset.id;
					open = false;
					editor.remove(id);
				}}><Icon name="trash" size={14} /></button
			>
		</span>
	</div>

	<div class="stack fields">
		<Field label="Sound like">
			<SearchPicker label="Sound like" value={targetValue === NOTHING ? null : targetValue} placeholder="Pick a target" groups={targetGroups} find={findProducts} browse actions={targetActions} onpick={(value) => void chooseTarget(value)} width={320} />
		</Field>
		{#if problem}<p class="note problem">{problem}</p>{/if}
		{#if targetValue !== MANUAL && targetValue !== NOTHING}
			{#if studio.status === 'error'}<p class="note problem">{studio.message}</p>{/if}
			<ApproximateSwitch {library} />
		{/if}
		<Field label="Software">
			<SoftwarePicker {studio} {setup} />
		</Field>
		<Field label="Filters">
			<span class="numbers value">{activeFilters} of {setup.slots.length}</span>
		</Field>
		{#if studio.inputs.profile?.preamp && studio.heard}
			<Field label="Preamp" title="What to set the software's preamp to">
				<span class="numbers value">{decibelText(studio.heard.preamp)}</span>
			</Field>
		{/if}
	</div>
	<!-- What this preset's EQ makes, kept as curves in the Library. -->
	<div class="stack">
		<button class="control quiet curve-action" disabled={!canAddCurve} title="Add the curve with this EQ on to the Library" onclick={() => library.addFromEq('after')}><Icon name="plus" size={14} />Add result as a curve</button>
		<button class="control quiet curve-action" disabled={!canAddCurve} title="Add the EQ's own curve to the Library" onclick={() => library.addFromEq('eq')}><Icon name="plus" size={14} />Add EQ curve</button>
	</div>
	<button bind:this={exportButton} class="control export" disabled={!studio.heard} title="Copy or download it for your EQ software" onclick={() => exportButton && onexport(exportButton)}><Icon name="download" size={14} />Export</button>
	<input bind:this={fileInput} type="file" hidden onchange={(event) => void chooseFile(event.currentTarget.files)} />
</HoverCard>

<style>
	/* Wide enough for "Approximate" and its (i). */
	.fields {
		--field-label-width: 112px;
	}
	.label {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Renaming, the name's text stays where the title's was. */
	.name-input {
		flex: 1;
		min-width: 0;
		margin-left: calc(-1 * var(--inset));
		font: inherit;
	}
	.curve-action {
		justify-content: flex-start;
	}
	.export {
		justify-content: center;
	}
</style>
