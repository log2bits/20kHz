<script lang="ts">
	// The EQ screen's left column, everything but the graph and its filters: which headphone,
	// then its presets as a numbered list. A preset's number is the key that plays it, so presets
	// compare by tapping 1, 2, 3. Each preset's target, software and export open beside it.
	import Section from '../ui/Section.svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import Menu, { type MenuItem } from '../ui/Menu.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import PresetPopover from './PresetPopover.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import { useGear } from '../../lib/gearControl.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import Switch from '../ui/Switch.svelte';

	let {
		library,
		sources,
		goals,
		editor,
		studio,
		setup,
		player,
		onopendb,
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
		onopendb: () => void;
		onimport: (anchor: HTMLElement) => void;
		onexport: (anchor: HTMLElement) => void;
		onblind: () => void;
	} = $props();

	/** Keys 1 to 9 play the presets, so only that many get numbers. */
	const NUMBERED = 9;
	const GEAR_VALUE = 'gear:';
	const FIND_IN_LIBRARY = 'library';

	const gear = useGear();
	const words = $derived(MODE_WORDS[deviceMode.current]);
	let importButton = $state<HTMLButtonElement | null>(null);
	/** The preset whose settings are open, and the row they open beside. */
	let openId = $state<string | null>(null);
	let rows = $state<Record<string, HTMLElement>>({});

	const openPreset = $derived(editor.list.find((preset) => preset.id === openId) ?? null);
	const yourGear = $derived(gear.gear.items.filter((item) => item.mode === deviceMode.current));
	const gearCurveIds = $derived(new Set(Object.values(gear.gear.curveIds)));
	const pickedGear = $derived(gear.gear.picked);
	const headphoneValue = $derived(pickedGear ? GEAR_VALUE + pickedGear.id : (library.eq.measurementId ?? NOTHING));
	const headphoneChoices = $derived.by((): (Choice | ChoiceGroup)[] => {
		const others = goals.measurementChoices.filter((choice) => !gearCurveIds.has(choice.value));
		return [
			{ value: NOTHING, label: words.pick, disabled: true },
			...(yourGear.length > 0 ? [{ group: 'Your gear', choices: yourGear.map((item) => ({ value: GEAR_VALUE + item.id, label: item.name })) }] : []),
			...(others.length > 0 ? [{ group: 'On the Library graph', choices: others }] : []),
			{ value: FIND_IN_LIBRARY, label: 'Find one in the Library' },
		];
	});
	/** Presets of a headphone that isn't your gear last only this visit. */
	const notYourGear = $derived(library.measurement !== undefined && !pickedGear && gear.gear.ofCurve(library.eq.measurementId) === undefined);

	const canAddCurve = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	const menuItems = $derived<MenuItem[]>([
		{ label: 'Add result as a curve', title: 'Add the curve with this EQ on to the library', disabled: !canAddCurve, run: () => library.addFromEq('after') },
		{ label: 'Add EQ curve', title: "Add the EQ's own curve to the library", disabled: !canAddCurve, run: () => library.addFromEq('eq') },
	]);

	function pickHeadphone(value: string) {
		if (value === FIND_IN_LIBRARY) return onopendb();
		if (value.startsWith(GEAR_VALUE)) return void gear.pick(value.slice(GEAR_VALUE.length));
		gear.unpick();
		library.setEq({ measurementId: value });
	}

	function subtitle(preset: Preset): string {
		const target = preset.target === undefined ? 'No target yet' : (preset.target?.name ?? 'Manual');
		return preset.software ? `${target}, ${preset.software}` : target;
	}

	function play(preset: Preset) {
		player.eqOn = true;
		editor.select(preset.id);
	}

	function showSettings(preset: Preset) {
		play(preset);
		openId = openId === preset.id ? null : preset.id;
	}

	function addPreset() {
		player.eqOn = true;
		openId = editor.create().id;
	}

	async function addToGear() {
		const measurement = library.measurement;
		if (measurement) await gear.addFromGraph(measurement);
	}
</script>

<aside class="preset-column" aria-label="Presets">
	<div class="scroll">
		<Section title={words.question}>
			{#if goals.lines.length === 0 && yourGear.length === 0}
				<button class="add" onclick={onopendb}><Icon name="plus" size={13} />{words.add}</button>
			{:else}
				<Select ariaLabel="The curve to EQ" value={headphoneValue} choices={headphoneChoices} onchange={pickHeadphone} />
			{/if}
			{#if notYourGear}
				<p class="note gear-note">
					Its presets go away when you leave.
					<button class="text-button" onclick={() => void addToGear()}>Add to my gear</button>
				</p>
			{/if}
		</Section>
		<Section title="Presets" aside={editor.list.length > 0 ? String(editor.list.length) : undefined}>
			{#snippet actions()}
				<button class="bare-icon action" aria-label="New preset" title="New preset" onclick={addPreset}><Icon name="plus" size={15} /></button>
				<button bind:this={importButton} class="bare-icon action" aria-label="Import a preset" title="Import a preset file" onclick={() => importButton && onimport(importButton)}><Icon name="upload" size={15} /></button>
				<button class="bare-icon action" aria-label="Blind compare" disabled={editor.list.length === 0} title={editor.list.length === 0 ? 'Make a preset to compare first' : 'Rank presets by ear without knowing which is which'} onclick={onblind}><Icon name="blind" size={15} /></button>
				<Menu label="More for this preset" items={menuItems} />
			{/snippet}
			{#if editor.list.length === 0}
				<button class="add" onclick={addPreset}><Icon name="plus" size={13} />Add a preset</button>
			{:else}
				<ol class="presets">
					<li>
						<button class="preset" class:picked={!player.eqOn} aria-current={!player.eqOn ? 'true' : undefined} title="Hear it with no EQ (0)" onclick={() => (player.eqOn = false)}>
							<span class="number numbers">0</span>
							<span class="text">
								<span class="name quiet">No EQ</span>
								<span class="subtitle">Plays untouched</span>
							</span>
						</button>
					</li>
					{#each editor.list as preset, index (preset.id)}
						{@const chosen = preset.id === editor.presets.selectedId}
						{@const picked = chosen && player.eqOn}
						<li class="row" bind:this={rows[preset.id]}>
							<button
								class="preset"
								class:picked
								class:resting={chosen && !player.eqOn}
								aria-current={picked ? 'true' : undefined}
								title={index < NUMBERED ? `Play ${preset.name} (${index + 1})` : `Play ${preset.name}`}
								onclick={() => play(preset)}
								ondblclick={() => showSettings(preset)}
								oncontextmenu={(event) =>
									contextMenu.open(event, [
										[
											{ label: 'Play', run: () => play(preset) },
											{ label: 'Settings', run: () => showSettings(preset) },
										],
										[{ label: 'Duplicate', run: () => editor.duplicate(preset.id) }],
										[{ label: 'Delete', danger: true, run: () => editor.remove(preset.id) }],
									])}
							>
								<span class="number numbers">{index < NUMBERED ? index + 1 : ''}</span>
								<span class="text">
									<span class="name">{preset.name}</span>
									<span class="subtitle">{subtitle(preset)}</span>
								</span>
							</button>
							<button class="bare-icon settings" class:open={openId === preset.id} aria-label="{preset.name}'s settings" title="Target, software and export" onclick={() => showSettings(preset)}><Icon name="chevronRight" size={14} /></button>
						</li>
					{/each}
				</ol>
			{/if}
			<div class="level-matched">
				<Switch checked={player.levelMatched} label="Level matched" onchange={(on) => player.setLevelMatched(on)}>
					<span title="Turns louder presets down so they compare at the same loudness">Level matched</span>
				</Switch>
			</div>
		</Section>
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
	/>
{/if}

<style>
	.preset-column {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		background: var(--surface-1);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}
	.add {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		height: 26px;
		padding: 0 var(--space-4);
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius-control);
		background: none;
		color: var(--accent);
		text-align: left;
	}
	.add:hover {
		border-color: var(--accent);
	}
	.presets {
		margin: 0 calc(-1 * var(--space-4));
		padding: 0;
		list-style: none;
	}
	.row {
		position: relative;
	}
	.settings {
		position: absolute;
		top: 50%;
		right: var(--space-3);
		transform: translateY(-50%);
	}
	.settings.open {
		color: var(--text-main);
	}
	.gear-note {
		margin: var(--space-3) 0 0;
	}
	.gear-note .text-button {
		padding: 0;
	}
	.preset {
		width: 100%;
		display: grid;
		grid-template-columns: 18px minmax(0, 1fr) 20px;
		align-items: center;
		column-gap: var(--space-4);
		min-height: 40px;
		padding: var(--space-2) var(--space-4);
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-main);
		text-align: left;
	}
	.preset:hover {
		background: var(--surface-hover);
	}
	.picked,
	.picked:hover {
		background: var(--surface-picked);
	}
	.number {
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
	.level-matched {
		margin-top: var(--space-3);
		color: var(--text-quiet);
	}
	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name,
	.subtitle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.subtitle {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.action {
		width: 26px;
		height: 26px;
		border-radius: var(--radius-control);
	}
	.keys {
		margin-top: auto;
		padding: var(--space-5) var(--space-6);
	}
	kbd {
		padding: 0 4px;
		border: 1px solid var(--line-strong);
		border-radius: 3px;
		font-family: var(--font-numbers);
		font-size: var(--size-caption);
	}
</style>
