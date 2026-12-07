<script lang="ts">
	// Loads a preset someone already has as the EQ, every filter pinned where the preset has it.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const PLACEHOLDER = 'Preamp: -6.2 dB\nFilter 1: ON PK Fc 105 Hz Gain -3.1 dB Q 0.70';
	const PASTED_NAME = 'the pasted preset';

	let text = $state('');
	let error = $state('');
	let warnings = $state<string[]>([]);
	let loadedName = $state('');
	let fileInput = $state<HTMLInputElement | null>(null);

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

	async function upload(files: FileList | null) {
		const file = files?.[0];
		if (file) load(file.name, await file.text());
	}
</script>

<Popover bind:open {anchor} label="Import a preset" width={360}>
	<div class="title">Import a preset</div>
	<textarea class="numbers" rows="5" placeholder={PLACEHOLDER} bind:value={text} aria-label="Preset text"></textarea>
	{#if error}<p class="error">{error}</p>{/if}
	{#if loadedName}<p class="note">Loaded {loadedName}.</p>{/if}
	{#each warnings as warning, index (index)}<p class="error">{warning}. Pinned at the nearest value it allows.</p>{/each}
	<div class="actions">
		<button class="text-button" disabled={!text.trim()} onclick={() => load(PASTED_NAME, text)}><Icon name="check" size={14} />Load pasted</button>
		<button class="text-button" onclick={() => fileInput?.click()}><Icon name="upload" size={14} />Upload a file</button>
	</div>
	<input bind:this={fileInput} type="file" accept=".txt,text/plain" hidden onchange={(event) => upload(event.currentTarget.files)} />
</Popover>

<style>
	.title {
		font-weight: 600;
		margin-bottom: 6px;
	}
	textarea {
		width: 100%;
		padding: 6px 8px;
		background: var(--field);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
		color: var(--text-main);
		white-space: pre;
		resize: vertical;
	}
	.actions {
		display: flex;
		gap: 4px;
		margin: 6px -8px 0;
	}
	.actions .text-button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.note,
	.error {
		margin: 6px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.error {
		color: var(--warning-text);
	}
</style>
