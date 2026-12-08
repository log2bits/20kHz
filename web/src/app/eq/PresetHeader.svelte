<script lang="ts">
	// The picked preset's name and what to do with it, over the graph: Auto EQ, export, and
	// the rarer actions in the "..." menu.
	import Menu, { type MenuItem } from '../ui/Menu.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import { decibelText } from '../../lib/numberText';
	import type { Library } from '../../lib/library.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let {
		library,
		studio,
		editor,
		onautoeq,
		onexport,
	}: { library: Library; studio: Studio; editor: PresetEditor; onautoeq: (anchor: HTMLElement) => void; onexport: (anchor: HTMLElement) => void } = $props();

	let autoEqButton = $state<HTMLButtonElement | null>(null);
	let exportButton = $state<HTMLButtonElement | null>(null);

	const preset = $derived(editor.selected);
	const canAddCurve = $derived(studio.curves !== null && library.measurement !== undefined && library.target !== undefined);
	const menuItems = $derived<MenuItem[]>([
		{ label: 'Duplicate', title: 'A copy to change without losing this one', disabled: !preset, run: () => preset && editor.duplicate(preset.id) },
		{ label: 'Delete', title: 'Remove this preset from this browser', disabled: !preset, run: () => preset && editor.remove(preset.id) },
		{ label: 'Add result as a curve', title: 'Add the curve with this EQ on to the library', disabled: !canAddCurve, run: () => library.addFromEq('after') },
		{ label: 'Add EQ curve', title: "Add the EQ's own curve to the library", disabled: !canAddCurve, run: () => library.addFromEq('eq') },
	]);
	const recipe = $derived(preset?.recipe?.target ? `Fit to ${preset.recipe.target}` : null);
</script>

<header class="preset-header">
	<div class="identity">
		{#if preset}
			<NumberInput kind="text" label="Preset name" value={preset.name} onchange={(name) => editor.rename(preset.id, name)} />
			<span class="detail">
				{#if preset.software}<span class="chip">{preset.software}</span>{/if}
				{#if studio.inputs.profile?.preamp && studio.heard}<span class="numbers" title="What to set the software's preamp to">Preamp {decibelText(studio.heard.preamp)}</span>{/if}
				{#if recipe}<span class="recipe">{recipe}</span>{/if}
			</span>
		{:else}
			<span class="empty">{editor.device ? 'No preset yet' : 'Pick a headphone to EQ'}</span>
		{/if}
	</div>
	<button bind:this={autoEqButton} class="main-button" disabled={!editor.device} title="Fit the EQ to a target" onclick={() => autoEqButton && onautoeq(autoEqButton)}>Auto EQ</button>
	<button bind:this={exportButton} class="text-button" disabled={!studio.solution} title="Copy or download it for your EQ software" onclick={() => exportButton && onexport(exportButton)}>Export</button>
	<Menu label="More for this preset" items={menuItems} />
</header>

<style>
	.preset-header {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-5) 0 var(--space-4) var(--space-5);
	}
	.identity {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-5);
	}
	/* The name reads as a heading until it's clicked to type a new one. */
	.identity > :global(.number-input) {
		width: 260px;
		flex: none;
		border-color: transparent;
		background: none;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.identity > :global(.number-input:hover) {
		border-color: var(--line-strong);
	}
	.identity > :global(.number-input:focus-within) {
		border-color: var(--accent);
		background: var(--field);
	}
	.detail {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-5);
		overflow: hidden;
		white-space: nowrap;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.chip {
		padding: 1px var(--space-3);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
		color: var(--text-main);
	}
	.recipe {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.empty {
		color: var(--text-quiet);
		font-size: var(--size-heading);
	}
</style>
