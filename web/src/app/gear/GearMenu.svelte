<script lang="ts">
	// A picked piece of gear's own settings, opened from its tab: its name, where its curve comes
	// from, how many presets it has, and removing it.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Select, { type Choice, type ChoiceGroup } from '../ui/Select.svelte';
	import { isLine, type Library } from '../../lib/library.svelte';
	import { curveFromFiles } from '../../lib/loading';
	import { plural } from '../../lib/numberText';
	import type { GearControl } from '../../lib/gearControl.svelte';
	import type { GearItem } from '../../lib/gear.svelte';

	let { open = $bindable(false), anchor, control, library, item, oneq }: { open?: boolean; anchor: Element | null; control: GearControl; library: Library; item: GearItem; oneq: () => void } = $props();

	const WIDTH = 320;
	const KEPT = 'kept';
	const FILE = 'file';
	const NONE = 'none';
	const KEPT_LABELS: Record<GearItem['curve']['kind'], string> = { product: 'The database average', saved: 'Saved with it', none: 'None yet' };

	const curveId = $derived(control.gear.curveIds[item.id] ?? null);
	const presetCount = $derived(control.presetCount(item.id));
	/** Other curves on the graph of the gear's kind, any of which can become its curve. */
	const others = $derived(library.items.filter(isLine).filter((line) => line.id !== curveId && line.kind === 'curve' && library.inMode(line)));
	const curveChoices = $derived<(Choice | ChoiceGroup)[]>([
		{ value: KEPT, label: KEPT_LABELS[item.curve.kind] },
		...(others.length > 0 ? [{ group: 'Use a curve on the graph', choices: others.map((line) => ({ value: line.id, label: line.name })) }] : []),
		{ group: 'Other', choices: [{ value: FILE, label: 'A measurement file' }, ...(item.curve.kind !== 'none' ? [{ value: NONE, label: 'None' }] : [])] },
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
		const line = library.find(value);
		if (line) control.useCurve(item.id, line);
	}

	async function chooseFile(files: FileList | null) {
		if (!files || files.length === 0) return;
		const source = await curveFromFiles(files);
		control.gear.setCurve(item.id, { kind: 'saved', source, df: null });
		await control.pick(item.id);
	}

	function focus(node: HTMLInputElement) {
		node.select();
	}
</script>

<Popover bind:open {anchor} side="below" label="{item.name}'s settings" width={WIDTH}>
	{#snippet actions()}
		<button class="bare-icon" aria-label="Rename" title="Rename" onclick={startRename}><Icon name="pencil" size={14} /></button>
		<button
			class="bare-icon"
			aria-label="Remove from my gear"
			title="Remove from my gear, with its presets. Its curve stays on the graph."
			onclick={() => {
				open = false;
				control.remove(item.id);
			}}><Icon name="trash" size={14} /></button
		>
	{/snippet}
	{#if renaming}
		<input class="field-box name-input" aria-label="Name" bind:value={nameInput} {@attach focus} onblur={finishRename} onkeydown={(event) => event.key === 'Enter' && finishRename()} />
	{:else}
		<h3 class="title">{item.name}</h3>
	{/if}
	<Field label="Curve">
		<Select ariaLabel="Curve" value={KEPT} choices={curveChoices} onchange={(value) => void chooseCurve(value)} />
	</Field>
	<Field label="EQ presets">
		<span class="value">{presetCount === 0 ? 'None yet' : plural(presetCount, 'preset')}</span>
	</Field>
	<button
		class="text-button open-eq"
		onclick={() => {
			open = false;
			oneq();
		}}>Open in EQ</button
	>
	<input bind:this={fileInput} type="file" hidden onchange={(event) => void chooseFile(event.currentTarget.files)} />
</Popover>

<style>
	.title {
		margin: 0 0 8px;
		font-size: var(--size-heading);
		padding-right: 60px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name-input {
		width: calc(100% - 70px);
		margin-bottom: 8px;
	}
	.value {
		color: var(--text-quiet);
	}
	.open-eq {
		margin-top: 8px;
	}
</style>
