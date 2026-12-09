<script lang="ts">
	// The EQ screen's left column, everything but the graph and its filters: which headphone
	// and what it should sound like, its presets as a numbered list, Auto EQ, the software and
	// export. A preset's number is the key that plays it, so presets compare by tapping 1, 2, 3.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import Section from '../ui/Section.svelte';
	import Select from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import Menu, { type MenuItem } from '../ui/Menu.svelte';
	import { contextMenu } from '../ui/contextMenu.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import AutoEqSection from './AutoEqSection.svelte';
	import SoftwareSection from './SoftwareSection.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import { decibelText } from '../../lib/numberText';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS } from '../library/modeWords';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import PlayerDock from '../shell/PlayerDock.svelte';
	import Switch from '../ui/Switch.svelte';

	let {
		library,
		sources,
		goals,
		editor,
		studio,
		setup,
		workspaces,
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
		workspaces: Workspaces;
		onopendb: () => void;
		onimport: (anchor: HTMLElement) => void;
		onexport: (anchor: HTMLElement) => void;
		onblind: () => void;
	} = $props();

	const ORIGIN_WORDS: Record<Preset['origin'], string> = { auto: 'Auto EQ', hand: 'By hand', import: 'Imported' };
	/** Keys 1 to 9 play the presets, so only that many get numbers. */
	const NUMBERED = 9;

	const words = $derived(MODE_WORDS[deviceMode.current]);
	let renamingId = $state<string | null>(null);
	let importButton = $state<HTMLButtonElement | null>(null);
	let exportButton = $state<HTMLButtonElement | null>(null);

	const picked = $derived(editor.selected);
	const canAddCurve = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	const menuItems = $derived<MenuItem[]>([
		{ label: 'Rename', disabled: !picked, run: () => picked && (renamingId = picked.id) },
		{ label: 'Duplicate', title: 'A copy to change without losing this one', disabled: !picked, run: () => picked && editor.duplicate(picked.id) },
		{ label: 'Delete', title: 'Remove this preset from this browser', disabled: !picked, run: () => picked && editor.remove(picked.id) },
		{ label: 'Add result as a curve', title: 'Add the curve with this EQ on to the library', disabled: !canAddCurve, run: () => library.addFromEq('after') },
		{ label: 'Add EQ curve', title: "Add the EQ's own curve to the library", disabled: !canAddCurve, run: () => library.addFromEq('eq') },
	]);

	function subtitle(preset: Preset): string {
		if (preset.device === null) return `For any ${words.product}`;
		if (preset.origin === 'auto' && preset.recipe?.target) return `Auto EQ to ${preset.recipe.target}`;
		return ORIGIN_WORDS[preset.origin];
	}
</script>

<aside class="preset-column" aria-label="Presets">
	<div class="scroll">
		<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
		<Section title={words.question}>
			{#if goals.lines.length === 0}
				<button class="add" onclick={onopendb}><Icon name="plus" size={13} />{words.add}</button>
			{:else}
				<Select ariaLabel="The curve to EQ" value={library.eq.measurementId ?? NOTHING} choices={[{ value: NOTHING, label: words.pick, disabled: true }, ...goals.measurementChoices]} onchange={(id) => void goals.pickMeasurement(id)} />
			{/if}
		</Section>
		<Section title="What should it sound like?">
			<!-- No EQ aims at nothing, so it shows no target. Picking one plays the preset again. -->
			<Select
				ariaLabel="The target"
				value={player.eqOn ? goals.targetValue : NOTHING}
				choices={goals.targetChoices}
				onchange={(value) => {
					player.eqOn = true;
					void goals.pickTarget(value);
				}}
			/>
		</Section>
		<Section title="Presets" aside={editor.list.length > 0 ? String(editor.list.length) : undefined}>
			{#snippet actions()}
				<button class="bare-icon action" aria-label="New preset" title="New flat preset" onclick={() => editor.create()}><Icon name="plus" size={15} /></button>
				<button bind:this={importButton} class="bare-icon action" aria-label="Import a preset" title="Import a preset file" onclick={() => importButton && onimport(importButton)}><Icon name="upload" size={15} /></button>
				<button class="bare-icon action" aria-label="Blind compare" disabled={editor.list.length === 0} title={editor.list.length === 0 ? 'Make a preset to compare first' : 'Rank presets by ear without knowing which is which'} onclick={onblind}><Icon name="blind" size={15} /></button>
				<Menu label="More for this preset" items={menuItems} />
			{/snippet}
			{#if editor.list.length === 0}
				<p class="note">{editor.device ? 'No presets yet.' : `Drag a filter on the graph to start a preset, or ${words.pick.toLowerCase()} to EQ toward a target.`}</p>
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
						<li>
							{#if renamingId === preset.id}
								<div class="preset picked" {@attach (box) => box.querySelector('input')?.select()}>
									<span class="number numbers">{index < NUMBERED ? index + 1 : ''}</span>
									<NumberInput
										kind="text"
										label="Preset name"
										value={preset.name}
										onchange={(name) => {
											editor.rename(preset.id, name);
											renamingId = null;
										}}
									/>
								</div>
							{:else}
								<button
									class="preset"
									class:picked
									class:resting={chosen && !player.eqOn}
									aria-current={picked ? 'true' : undefined}
									title={index < NUMBERED ? `Play ${preset.name} (${index + 1}). Double-click to rename.` : `Play ${preset.name}. Double-click to rename.`}
									onclick={() => {
										player.eqOn = true;
										editor.select(preset.id);
									}}
									ondblclick={() => (renamingId = preset.id)}
									oncontextmenu={(event) =>
										contextMenu.open(event, [
											[{ label: 'Play', run: () => { player.eqOn = true; editor.select(preset.id); } }],
											[
												{ label: 'Rename', run: () => (renamingId = preset.id) },
												{ label: 'Duplicate', run: () => editor.duplicate(preset.id) },
											],
											[{ label: 'Delete', danger: true, run: () => editor.remove(preset.id) }],
										])}
								>
									<span class="number numbers">{index < NUMBERED ? index + 1 : ''}</span>
									<span class="text">
										<span class="name">{preset.name}</span>
										<span class="subtitle">{subtitle(preset)}</span>
									</span>
									{#if preset.software}<span class="software" title="Made for {preset.software}">{preset.software}</span>{/if}
								</button>
							{/if}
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
		<AutoEqSection {studio} {library} scores={sources.scores} hasMeasurement={library.measurement !== undefined} hasTarget={library.target !== undefined} />
		<SoftwareSection {studio} {setup}>
			<div class="export">
				{#if studio.inputs.profile?.preamp && studio.heard}
					<span class="label" title="What to set the software's preamp to">Preamp</span>
					<span class="numbers">{decibelText(studio.heard.preamp)}</span>
				{/if}
				<button bind:this={exportButton} class="main-button" disabled={!studio.heard} title="Copy or download it for your EQ software" onclick={() => exportButton && onexport(exportButton)}>Export</button>
			</div>
		</SoftwareSection>
		<p class="keys note">Keys <kbd>1</kbd> to <kbd>9</kbd> play a preset, <kbd>0</kbd> turns the EQ off and <kbd>Tab</kbd> goes back to the last one.</p>
	</div>
	<PlayerDock {player} />
</aside>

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
	.preset {
		width: 100%;
		display: grid;
		grid-template-columns: 18px minmax(0, 1fr) auto;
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
	.software {
		max-width: 96px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-quiet);
		font-size: var(--size-caption);
	}
	.action {
		width: 26px;
		height: 26px;
		border-radius: var(--radius-control);
	}
	.export {
		margin-top: var(--space-4);
		display: flex;
		align-items: center;
		gap: var(--space-4);
	}
	.export .label {
		color: var(--text-quiet);
	}
	.export .main-button {
		margin-left: auto;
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
