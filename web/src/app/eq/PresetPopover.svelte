<script lang="ts">
	// One preset's settings, opened beside its row over the graph. A preset aims at a target,
	// which Auto EQ fits toward, or is Manual, with the filters moved by hand. Each keeps its own
	// target and EQ software, so two presets of one headphone can aim at different sounds.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import SoftwarePicker from './SoftwarePicker.svelte';
	import TargetFit from './TargetFit.svelte';
	import { NOTHING, type GoalChoices } from './goalChoices.svelte';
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
		onexport: (anchor: HTMLElement) => void;
	} = $props();

	const WIDTH = 340;
	const MANUAL = 'manual';
	const OWN_FILE = 'file';

	/** A new preset asks for its target, and a Manual one has none. */
	const targetValue = $derived(preset.target === undefined ? NOTHING : (library.eq.targetId ?? MANUAL));
	const targetChoices = $derived.by((): (Choice | ChoiceGroup)[] => {
		const onGraph = goals.lines.filter((line) => line.id !== library.eq.measurementId);
		const fromCatalog = goals.targetChoices.find((choice): choice is ChoiceGroup => 'group' in choice && choice.group === 'Targets');
		return [
			...(preset.target === undefined ? [{ value: NOTHING, label: 'Pick a target', disabled: true }] : []),
			{ value: MANUAL, label: 'Manual', hint: 'No target. Move the filters by hand.' },
			...(onGraph.length > 0 ? [{ group: 'On the graph', choices: onGraph.map((line) => ({ value: line.id, label: line.name, dfStatus: line.dfStatus })) }] : []),
			...(fromCatalog ? [fromCatalog] : []),
			{ group: 'Other', choices: [{ value: OWN_FILE, label: 'Your own target file' }] },
		];
	});
	const activeFilters = $derived(studio.heard?.filters.filter((filter) => !isIdle(filter)).length ?? 0);

	let renaming = $state(false);
	let nameInput = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);
	let exportButton = $state<HTMLButtonElement | null>(null);
	let problem = $state('');

	async function chooseTarget(value: string) {
		problem = '';
		if (value === OWN_FILE) return fileInput?.click();
		editor.aim(value === MANUAL ? null : await goals.targetIdOf(value));
	}

	async function chooseFile(files: FileList | null) {
		if (!files || files.length === 0) return;
		try {
			const source = await curveFromFiles(files);
			const added = library.add({ kind: 'curve', name: source.curve.meta.name || files[0].name.replace(/\.[^.]+$/, ''), source });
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

<Popover bind:open {anchor} side="right" label="{preset.name}'s settings" width={WIDTH}>
	{#snippet actions()}
		<button class="bare-icon" aria-label="Rename" title="Rename" onclick={startRename}><Icon name="pencil" size={14} /></button>
		<button class="bare-icon" aria-label="Duplicate" title="A copy to change without losing this one" onclick={() => editor.duplicate(preset.id)}><Icon name="copy" size={14} /></button>
		<button
			class="bare-icon"
			aria-label="Delete"
			title="Delete this preset"
			onclick={() => {
				open = false;
				editor.remove(preset.id);
			}}><Icon name="trash" size={14} /></button
		>
	{/snippet}
	{#if renaming}
		<input class="field-box name-input" aria-label="Preset name" bind:value={nameInput} {@attach focus} onblur={finishRename} onkeydown={(event) => event.key === 'Enter' && finishRename()} />
	{:else}
		<h3 class="title">{preset.name}</h3>
	{/if}

	<Field label="Target">
		<Select ariaLabel="Target" value={targetValue} choices={targetChoices} onchange={(value) => void chooseTarget(value)} />
	</Field>
	{#if problem}<p class="note problem">{problem}</p>{/if}
	{#if targetValue === MANUAL}
		<p class="note">Drag the filters on the graph, or click it to add one.</p>
	{:else if targetValue !== NOTHING}
		<TargetFit {studio} {library} scores={sources.scores} />
	{/if}

	<div class="rule"></div>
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
	<div class="export">
		<button bind:this={exportButton} class="main-button" disabled={!studio.heard} title="Copy or download it for your EQ software" onclick={() => exportButton && onexport(exportButton)}>Export</button>
	</div>
	<input bind:this={fileInput} type="file" hidden onchange={(event) => void chooseFile(event.currentTarget.files)} />
</Popover>

<style>
	.title {
		margin: 0 0 8px;
		padding-right: 90px;
		font-size: var(--size-heading);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name-input {
		width: calc(100% - 100px);
		margin-bottom: 8px;
	}
	.note {
		margin: 4px 0;
	}
	.rule {
		height: 1px;
		margin: 10px 0 6px;
		background: var(--line-soft);
	}
	.value {
		color: var(--text-main);
	}
	.export {
		display: flex;
		justify-content: flex-end;
		margin-top: 8px;
	}
</style>
