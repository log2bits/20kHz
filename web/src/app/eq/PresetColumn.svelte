<script lang="ts">
	// The EQ screen's left column: which headphone, then its presets as a numbered list. The
	// number is the key that plays it, so presets compare by tapping 1, 2, 3.
	import ModeSwitch from '../library/ModeSwitch.svelte';
	import Section from '../ui/Section.svelte';
	import Select from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
	import { deviceMode, type DeviceMode } from '../../lib/deviceMode.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let {
		library,
		goals,
		editor,
		workspaces,
		onopendb,
		onimport,
		onblind,
	}: { library: Library; goals: GoalChoices; editor: PresetEditor; workspaces: Workspaces; onopendb: () => void; onimport: (anchor: HTMLElement) => void; onblind: () => void } = $props();

	const QUESTION: Record<DeviceMode, string> = { headphones: 'Which headphone?', iem: 'Which in-ear?', raw: 'Which curve?' };
	const PICK: Record<DeviceMode, string> = { headphones: 'Pick a headphone', iem: 'Pick an in-ear', raw: 'Pick a curve' };
	const ADD: Record<DeviceMode, string> = { headphones: 'Add a headphone from the DB', iem: 'Add an in-ear from the DB', raw: 'Add a curve from the DB' };
	const ORIGIN_WORDS: Record<Preset['origin'], string> = { auto: 'Auto EQ', hand: 'By hand', import: 'Imported' };
	/** Keys 1 to 9 play the presets, so only that many get numbers. */
	const NUMBERED = 9;

	let renamingId = $state<string | null>(null);
	let importButton = $state<HTMLButtonElement | null>(null);

	function subtitle(preset: Preset): string {
		if (preset.device === null) return 'For any headphone';
		return preset.origin === 'auto' && preset.recipe?.target ? `Fit to ${preset.recipe.target}` : ORIGIN_WORDS[preset.origin];
	}
</script>

<aside class="preset-column" aria-label="Presets">
	<ModeSwitch onswitch={(mode) => workspaces.switchTo(mode)} />
	<Section title={QUESTION[deviceMode.current]}>
		{#if goals.lines.length === 0}
			<button class="add" onclick={onopendb}><Icon name="plus" size={13} />{ADD[deviceMode.current]}</button>
		{:else}
			<Select ariaLabel="The curve to EQ" value={library.eq.measurementId ?? NOTHING} choices={[{ value: NOTHING, label: PICK[deviceMode.current], disabled: true }, ...goals.measurementChoices]} onchange={(id) => void goals.pickMeasurement(id)} />
		{/if}
		<ApproximateSwitch {library} curve={library.measurement} />
	</Section>
	<Section title="Presets" aside={editor.list.length > 0 ? String(editor.list.length) : undefined}>
		{#if editor.list.length === 0}
			<p class="note">{editor.device ? 'Its first preset shows up here once Auto EQ has a target to aim at.' : 'Pick a headphone, and its presets show up here.'}</p>
		{:else}
			<ol class="presets">
				{#each editor.list as preset, index (preset.id)}
					{@const picked = preset.id === editor.presets.selectedId}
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
								aria-current={picked ? 'true' : undefined}
								title={index < NUMBERED ? `Play ${preset.name} (${index + 1}). Double-click to rename.` : `Play ${preset.name}. Double-click to rename.`}
								onclick={() => editor.select(preset.id)}
								ondblclick={() => (renamingId = preset.id)}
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
		<div class="actions">
			<button bind:this={importButton} class="text-button" disabled={!editor.device} title="Make a preset from one you already have, every filter pinned where it's set" onclick={() => importButton && onimport(importButton)}>Import</button>
			<button class="text-button" disabled={editor.list.length < 2} title="Hear presets without knowing which is which, and rank them" onclick={onblind}>Blind compare</button>
		</div>
	</Section>
	<p class="keys note">Keys <kbd>1</kbd> to <kbd>9</kbd> play a preset, <kbd>0</kbd> turns the EQ off and <kbd>Tab</kbd> goes back to the last one.</p>
</aside>

<style>
	.preset-column {
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--surface-1);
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
	.picked .number {
		color: var(--accent);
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
	.actions {
		display: flex;
		gap: var(--space-2);
		margin-top: var(--space-4);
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
