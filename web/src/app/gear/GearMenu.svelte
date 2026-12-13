<script lang="ts">
	// A picked piece of gear's own settings, opened from its row in My gear: its name, where its
	// curve comes from, how many presets it has, and removing it. A file picked here is saved to
	// My files, and the gear points at it.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import { isLine, type Library } from '../../lib/library.svelte';
	import { curveFromFiles } from '../../lib/loading';
	import { plural } from '../../lib/numberText';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { GearItem } from '../../lib/gear.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { open = $bindable(false), anchor, control, library, sources, item }: { open?: boolean; anchor: Element | null; control: GearControl; library: Library; sources: Sources; item: GearItem } = $props();

	const WIDTH = 320;
	const KEPT = 'kept';
	const FILE = 'file';
	const NONE = 'none';
	const MY_FILE = 'my-file:';
	const KEPT_LABELS: Record<GearItem['curve']['kind'], string> = { product: 'The database average', file: 'One of my files', saved: 'Saved with it', none: 'None yet' };

	const curveId = $derived(control.gear.curveIds[item.id] ?? null);
	const presetCount = $derived(control.presetCount(item.id));
	/** Other curves on the graph of the gear's kind, any of which can become its curve. */
	const others = $derived(library.items.filter(isLine).filter((line) => line.id !== curveId && line.kind === 'curve' && library.inMode(line)));
	const keptFile = $derived(item.curve.kind === 'file' ? sources.myFiles.find(item.curve.file) : undefined);
	const otherFiles = $derived(sources.myFiles.files.filter((file) => !file.target && file !== keptFile));
	const curveChoices = $derived<(Choice | ChoiceGroup)[]>([
		{ value: KEPT, label: keptFile?.name ?? KEPT_LABELS[item.curve.kind] },
		...(otherFiles.length > 0 ? [{ group: 'My files', choices: otherFiles.map((file) => ({ value: MY_FILE + file.id, label: file.name })) }] : []),
		...(others.length > 0 ? [{ group: 'Use a curve on the graph', choices: others.map((line) => ({ value: line.id, label: line.name })) }] : []),
		{ group: 'Other', choices: [{ value: FILE, label: 'Upload a file' }, ...(item.curve.kind !== 'none' ? [{ value: NONE, label: 'None' }] : [])] },
	]);

	let renaming = $state(false);
	let nameInput = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);

	function startRename() {
		nameInput = item.name;
		renaming = true;
	}

	function finishRename() {
		control.gear.rename(item.id, nameInput);
		renaming = false;
	}

	async function chooseCurve(value: string) {
		if (value === KEPT) return;
		if (value === FILE) return fileInput?.click();
		if (value === NONE) return control.gear.setCurve(item.id, { kind: 'none' });
		if (value.startsWith(MY_FILE)) {
			control.gear.setCurve(item.id, { kind: 'file', file: value.slice(MY_FILE.length) });
			return await control.curveChanged(item.id);
		}
		const line = library.find(value);
		if (line) control.useCurve(item.id, line);
	}

	async function chooseFile(files: FileList | null) {
		if (!files || files.length === 0) return;
		const file = sources.myFiles.add(await curveFromFiles(files), 'file');
		control.gear.setCurve(item.id, { kind: 'file', file: file.id });
		await control.curveChanged(item.id);
	}

	function focus(node: HTMLInputElement) {
		node.select();
	}
</script>

<Popover bind:open {anchor} side="right" label="{item.name}'s settings" title={renaming ? undefined : item.name} width={WIDTH}>
	{#snippet actions()}
		<button class="control quiet square" aria-label="Rename" title="Rename" onclick={startRename}><Icon name="pencil" size={14} /></button>
		<button
			class="control quiet square"
			aria-label="Remove from my gear"
			title="Remove from my gear, with its presets. Its curve stays on the graph."
			onclick={() => {
				open = false;
				control.remove(item.id);
			}}><Icon name="trash" size={14} /></button
		>
	{/snippet}
	<div class="stack">
		{#if renaming}
			<input class="field-box" aria-label="Name" bind:value={nameInput} {@attach focus} onblur={finishRename} onkeydown={(event) => event.key === 'Enter' && finishRename()} />
		{/if}
		<Field label="Curve">
			<Select ariaLabel="Curve" value={KEPT} choices={curveChoices} onchange={(value) => void chooseCurve(value)} />
		</Field>
		<Field label="EQ presets">
			<span class="value">{presetCount === 0 ? 'None yet' : plural(presetCount, 'preset')}</span>
		</Field>
	</div>
	<input bind:this={fileInput} type="file" hidden onchange={(event) => void chooseFile(event.currentTarget.files)} />
</Popover>

<style>
	.value {
		color: var(--text-quiet);
	}
</style>
