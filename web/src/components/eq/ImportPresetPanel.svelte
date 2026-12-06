<script lang="ts">
	// Loads a preset someone already has as the EQ, every filter pinned where the preset has it.
	import Panel from '../../ui/Panel.svelte';
	import FileButton from '../../ui/FileButton.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const PLACEHOLDER = 'Preamp: -6.2 dB\nFilter 1: ON PK Fc 105 Hz Gain -3.1 dB Q 0.70';
	const PASTED_NAME = 'Pasted preset';

	let text = $state('');
	let error = $state('');
	let warnings = $state<string[]>([]);
	let loadedName = $state('');

	function load(name: string, presetText: string) {
		try {
			warnings = studio.importPreset(presetText);
			error = '';
			loadedName = name;
			text = '';
		} catch (failure) {
			error = failure instanceof Error ? failure.message : String(failure);
			warnings = [];
			loadedName = '';
		}
	}

	async function upload(files: File[]) {
		load(files[0].name, await files[0].text());
	}
</script>

<Panel floating title="Import a preset" help="importPreset" bind:open {anchor} placeKey="import-preset" width={360}>
	<textarea class="mono" rows="5" placeholder={PLACEHOLDER} bind:value={text} aria-label="Preset text"></textarea>
	{#if error}<p class="panel-error">{error}</p>{/if}
	{#if loadedName}<p class="panel-note">Loaded {loadedName}.</p>{/if}
	{#each warnings as warning, index (index)}<p class="panel-error warning">{warning}. Pinned at the nearest value it allows.</p>{/each}
	{#snippet actions()}
		<FileButton icon="upload" label="Upload a preset file" accept=".txt,text/plain" onfiles={upload} />
		<IconButton icon="check" label="Load the pasted preset" disabled={!text.trim()} onclick={() => load(PASTED_NAME, text)} />
	{/snippet}
</Panel>

<style>
	textarea {
		font-size: var(--text-small);
		white-space: pre;
	}
	.warning {
		color: var(--warning);
	}
</style>
