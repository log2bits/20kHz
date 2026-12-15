<script lang="ts">
	// The EQ screen's left column, everything but the graph: which headphone, picked from your
	// gear, your files and the curves on the graph before any typing, or a search of the whole
	// database, then its presets as a numbered list. A preset's number is the key that plays it, so presets
	// compare by tapping 1, 2, 3. Each preset's target, software and export open beside it.
	import Section from '../ui/Section.svelte';
	import AutoEqButton from './AutoEqButton.svelte';
	import SearchPicker, { type PickerGroup, type PickerAction } from '../ui/SearchPicker.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import { fileIdOf } from '../../lib/origin';
	import { productName, type ProductSummary } from '../../lib/database.svelte';
	import { MODE_OF_KIND } from '../library/results';
	import type { HeadphoneKind } from '../../lib/types';
	import Icon from '../ui/Icon.svelte';
	import PresetPopover from './PresetPopover.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS, PREFERENCE_QUESTION, PREFERENCE_PICK } from '../library/modeWords';
	import { graphScale } from '../../lib/graphScale.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import { useGear } from '../../lib/gearControl.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';

	let {
		library,
		sources,
		goals,
		editor,
		studio,
		setup,
		player,
		onimport,
		onexport,
		onblind,
	}: {
		library: Library;
		sources: Sources;
		goals: GoalChoices;
		editor: PresetEditor;
		studio: Studio;
		player: Player;
		setup: Setup;
		onimport: (anchor: HTMLElement) => void;
		onexport: (anchor: HTMLElement) => void;
		onblind: (anchor: Element) => void;
	} = $props();

	/** Keys 1 to 9 play the presets, so only that many get numbers. */
	const NUMBERED = 9;
	const GEAR_VALUE = 'gear:';
	const PRODUCT_VALUE = 'product:';
	const FILE_VALUE = 'file:';
	/** Database matches the picker lists per kind of headphone. */
	const FOUND_LIMIT = 12;
	/** With nothing typed, the picker lists every product, most measured first. */
	const EVERY_PRODUCT = 100_000;

	const gear = useGear();
	const words = $derived(MODE_WORDS[deviceMode.current]);
	/** In Preference, EQ takes a headphone or an in-ear, so it asks for a product. */
	const question = $derived(graphScale.versusPreference ? PREFERENCE_QUESTION : words.question);
	const pickWords = $derived(graphScale.versusPreference ? PREFERENCE_PICK : words.pick);
	let importButton = $state<HTMLButtonElement | null>(null);
	/** The preset whose settings are open, and the row they open beside. */
	let openId = $state<string | null>(null);
	let rows = $state<Record<string, HTMLElement>>({});

	const openPreset = $derived(editor.list.find((preset) => preset.id === openId) ?? null);
	/** All your gear, of every kind. Picking one of another kind switches to it. */
	const yourGear = $derived(gear.gear.items);
	/** Your files that could be the headphone: not targets, and not gear, which is listed above. */
	const yourFiles = $derived(sources.myFiles.files.filter((file) => !file.target && !gear.owns({ file: file.id })));
	const gearCurveIds = $derived(new Set(Object.values(gear.gear.curveIds)));
	const pickedGear = $derived(gear.gear.picked);
	/** The gear EQ works on: picked here, or whose curve EQ moved to on its own. */
	const shownGear = $derived(pickedGear ?? gear.gear.ofCurve(library.eq.measurementId));
	const headphoneValue = $derived(shownGear ? GEAR_VALUE + shownGear.id : (library.eq.measurementId ?? NOTHING));
	const headphoneGroups = $derived.by((): PickerGroup[] => {
		// Your files on the graph are listed under My files, so they're left out here.
		const others = goals.measurementChoices.filter((choice) => !gearCurveIds.has(choice.value) && fileIdOf(library.find(choice.value)?.origin ?? null) === null);
		return [
			{ group: 'My gear', choices: yourGear.map((item) => ({ value: GEAR_VALUE + item.id, label: item.name, icon: MODE_WORDS[item.mode].icon })) },
			{ group: 'My files', choices: yourFiles.map((file) => ({ value: sources.fileOnGraph(file)?.id ?? FILE_VALUE + file.id, label: file.name })) },
			{ group: 'On the graph', choices: others.map((choice) => ({ value: choice.value, label: choice.label })) },
		];
	});
	/** Found products, kept so picking one can add it. */
	let found = new Map<number, ProductSummary>();
	function findHeadphones(text: string): PickerGroup[] {
		const database = sources.database;
		if (database.status !== 'ready') return [];
		found = new Map();
		if (!text) {
			// Nothing typed: every headphone and in-ear in one list, most measured first.
			const products = database.search('', EVERY_PRODUCT);
			for (const product of products) found.set(product.product, product);
			return [{ group: 'Database', choices: products.map((product) => ({ value: PRODUCT_VALUE + product.product, label: productName(product), icon: MODE_WORDS[product.category].icon })) }];
		}
		return (['over_ear', 'iem'] as HeadphoneKind[]).map((kind) => {
			const products = database.search(text, FOUND_LIMIT, kind);
			for (const product of products) found.set(product.product, product);
			const mode = MODE_OF_KIND[kind];
			return { group: `Database, ${MODE_WORDS[mode].products}`, choices: products.map((product) => ({ value: PRODUCT_VALUE + product.product, label: productName(product), icon: MODE_WORDS[mode].icon })) };
		});
	}
	let fileInput = $state<HTMLInputElement | null>(null);
	const headphoneActions: PickerAction[] = [
		{ label: 'Upload a measurement file', icon: 'upload', run: () => fileInput?.click() },
	];
	async function addFiles(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = '';
		const before = new Set(library.items.map((item) => item.id));
		await sources.addFiles(files);
		const added = library.items.find((item) => !before.has(item.id));
		if (added) pickHeadphone(added.id);
	}
	/** Presets of a headphone that isn't your gear last only this visit. */
	const notYourGear = $derived(library.measurement !== undefined && !pickedGear && gear.gear.ofCurve(library.eq.measurementId) === undefined);


	async function pickHeadphone(value: string) {
		if (value.startsWith(PRODUCT_VALUE)) {
			const product = found.get(Number(value.slice(PRODUCT_VALUE.length)));
			if (!product) return;
			// A product's category names the mode that lists it.
			if (product.category !== deviceMode.current) sources.switchMode?.(product.category);
			const item = await sources.addProduct(product);
			if (!item) return;
			gear.unpick();
			library.setEq({ measurementId: item.id });
			return;
		}
		if (value.startsWith(GEAR_VALUE)) return void gear.pick(value.slice(GEAR_VALUE.length));
		if (value.startsWith(FILE_VALUE)) {
			const file = sources.myFiles.find(value.slice(FILE_VALUE.length));
			if (!file) return;
			value = sources.addFile(file).id;
		}
		gear.unpick();
		// In Preference, a curve of the other kind switches the kind in use to it, keeping the target.
		const picked = library.find(value);
		const kind = picked ? library.kindOf(picked) : null;
		if (kind && kind !== 'speaker' && kind !== deviceMode.deviceKind) sources.switchMode?.(MODE_OF_KIND[kind]);
		library.setEq({ measurementId: value });
	}

	function play(preset: Preset) {
		player.eqOn = true;
		editor.select(preset.id);
	}

	/** Clicking the chevron or picking Settings keeps them open, as using them does. */
	function showSettings(preset: Preset) {
		play(preset);
		clearTimers();
		// A click on the button of a panel opened by hovering keeps it open. Only a click on a
		// kept one closes it.
		const closing = openId === preset.id && pinned;
		pinned = !closing;
		openId = closing ? null : preset.id;
	}

	function addPreset() {
		player.eqOn = true;
		clearTimers();
		openId = editor.create().id;
		pinned = true;
	}

	// Pointing at a preset shows its settings beside it right away, as the Library's rows show
	// their cards. They close once the pointer leaves the row and them, unless they've been used,
	// since then they're being worked in, maybe from a picker that opened out of them.
	const CROSSING_MS = 150;
	let pinned = $state(false);
	let closing: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		if (openId === null) pinned = false;
	});

	function clearTimers() {
		clearTimeout(closing);
	}

	/** Only the preset you're on shows its settings on hover. Another one's would show the
	 *  software and target of the one playing, since those belong to the EQ in use. */
	function hoverRow(preset: Preset) {
		clearTimers();
		if (!pinned && preset.id === editor.presets.selectedId) openId = preset.id;
	}

	// Double-clicking a preset's name renames it in its row.
	let renamingId = $state<string | null>(null);
	let nameInput = $state('');
	function startRename(preset: Preset) {
		clearTimers();
		openId = null;
		nameInput = preset.name;
		renamingId = preset.id;
	}
	function finishRename() {
		if (renamingId) editor.rename(renamingId, nameInput);
		renamingId = null;
	}
	function renameKey(event: KeyboardEvent) {
		if (event.key === 'Enter') finishRename();
		if (event.key !== 'Escape') return;
		// Escape leaves the name as it was, and goes no further.
		event.preventDefault();
		event.stopPropagation();
		renamingId = null;
	}
	function selectAll(node: HTMLInputElement) {
		node.select();
	}

	function leaveHover() {
		clearTimers();
		if (!pinned) closing = setTimeout(() => (openId = null), CROSSING_MS);
	}

	const settingsHover = {
		enter: () => clearTimeout(closing),
		leave: leaveHover,
		use: () => {
			clearTimers();
			pinned = true;
		},
	};


	async function addToGear() {
		const measurement = library.measurement;
		if (measurement) await gear.addFromGraph(measurement);
	}
</script>

<aside class="preset-column side-panel panel" aria-label="Presets">
	<div class="scroll">
		<Section title="Equalizer">
			<SearchPicker label={question} value={headphoneValue === NOTHING ? null : headphoneValue} placeholder={pickWords} groups={headphoneGroups} find={findHeadphones} browse actions={headphoneActions} onpick={(value) => void pickHeadphone(value)} />
			<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={addFiles} />
		</Section>
		<Section title="Presets">
			{#snippet actions()}
				<button class="control quiet square" aria-label="New preset" title="New preset" onclick={addPreset}><Icon name="plus" size={15} /></button>
				<button bind:this={importButton} class="control quiet square" aria-label="Import a preset" title="Import a preset file" onclick={() => importButton && onimport(importButton)}><Icon name="upload" size={15} /></button>
				<!-- A setting for every preset. Each preset's own are in its popup. -->
				<button class="control square" class:quiet={!player.levelMatched} class:picked={player.levelMatched} aria-pressed={player.levelMatched} aria-label="Level matched" title="Level matched: louder presets are turned down so they compare at the same loudness" onclick={() => player.setLevelMatched(!player.levelMatched)}><Icon name="level" size={15} /></button>
			{/snippet}
			{#if editor.list.length === 0}
				<button class="control" onclick={addPreset}><Icon name="plus" size={14} />Add a preset</button>
			{:else}
				<ol class="presets stack">
					<li>
						<button class="list-row preset" class:picked={!player.eqOn} aria-current={!player.eqOn ? 'true' : undefined} title="Hear it with no EQ (0)" onclick={() => (player.eqOn = false)}>
							<span class="number numbers">0</span>
							<span class="label quiet">No EQ</span>
						</button>
					</li>
					{#each editor.list as preset, index (preset.id)}
						{@const chosen = preset.id === editor.presets.selectedId}
						{@const picked = chosen && player.eqOn}
						<li class="preset-item" bind:this={rows[preset.id]} onpointerenter={() => hoverRow(preset)} onpointerleave={leaveHover}>
							{#if renamingId === preset.id}
								<div class="list-row preset renaming">
									<span class="number numbers">{index < NUMBERED ? index + 1 : ''}</span>
									<input class="rename" aria-label="Preset name" bind:value={nameInput} {@attach selectAll} onblur={finishRename} onkeydown={renameKey} />
								</div>
							{:else}
								<button
									class="list-row preset"
									class:picked
									class:resting={chosen && !player.eqOn}
									aria-current={picked ? 'true' : undefined}
									title={index < NUMBERED ? `Play ${preset.name} (${index + 1}). Double-click to rename` : `Play ${preset.name}. Double-click to rename`}
									onclick={() => play(preset)}
									ondblclick={() => startRename(preset)}
								>
									<span class="number numbers">{index < NUMBERED ? index + 1 : ''}</span>
									<span class="label">{preset.name}</span>
								</button>
							{/if}
							<button class="bare-icon settings" class:open={openId === preset.id} aria-label="{preset.name}'s settings" title="Target, software and export" onclick={() => showSettings(preset)}><Icon name="chevronRight" size={14} /></button>
						</li>
					{/each}
				</ol>
			{/if}
		</Section>
		<!-- What you do once there are presets: start the EQ over, rank them by ear, keep them. -->
		<div class="after stack">
			<AutoEqButton {studio} />
			<button class="control quiet" disabled={!setup.profile} title="Put every filter back at 0 dB" onclick={() => studio.resetFilters()}><Icon name="reset" size={14} />Reset filters</button>
			<button class="control quiet" disabled={editor.list.length === 0} title={editor.list.length === 0 ? 'Make a preset to rank first' : 'Rank the presets by ear without knowing which is which'} onclick={(event) => onblind(event.currentTarget)}><Icon name="blind" size={14} />Blind ranking</button>
			{#if notYourGear}
				<button class="control quiet" title="Keep this headphone and the preset you're on" onclick={() => void addToGear()}><Icon name="plus" size={14} />Add to my gear</button>
				<p class="note">Presets aren't saved here. Add it to your gear to keep the one you're on.</p>
			{/if}
		</div>
		<p class="keys note">Keys <kbd>1</kbd> to <kbd>9</kbd> play a preset, <kbd>0</kbd> turns the EQ off.</p>
	</div>
	<PlayerDock {player} />
</aside>

{#if openPreset}
	<PresetPopover
		bind:open={() => openId !== null, (open) => { if (!open) openId = null; }}
		anchor={rows[openPreset.id] ?? null}
		preset={openPreset}
		{editor}
		{studio}
		{setup}
		{library}
		{sources}
		{goals}
		{onexport}
		hover={settingsHover}
		{pinned}
	/>
{/if}

<style>
	/* The panel's sections scroll, and the player stays at its foot. */
	.scroll {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--group);
		overflow-y: auto;
	}
	/* Full-width buttons, their words at the start like the rows above. */
	.after .control {
		justify-content: flex-start;
	}
	.presets {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.preset-item {
		position: relative;
	}
	/* Room at the row's end for its settings chevron, which sits over it. */
	.preset-item .preset {
		padding-right: calc(var(--inset) + var(--control));
	}
	/* The name being typed sits where the row's name was, in a row lit like a focused field. */
	.renaming {
		box-shadow: var(--edge-focus);
	}
	.rename {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		outline: none;
	}
	.settings {
		position: absolute;
		top: 0;
		right: var(--inset);
		height: var(--control);
	}
	.settings.open {
		color: var(--text-main);
	}
	.number {
		width: 12px;
		flex: none;
		color: var(--text-quiet);
		text-align: center;
	}
	.picked .number,
	.resting .number {
		color: var(--accent);
	}
	.quiet {
		color: var(--text-quiet);
	}
	.keys {
		margin-top: auto;
	}
	kbd {
		padding: 0 var(--gap);
		border: 0;
		box-shadow: var(--edge-control);
		border-radius: calc(var(--radius-pill) / 2);
		font-family: var(--font-numbers);
		font-size: var(--size-caption);
	}
</style>
