<script lang="ts">
	import type { Studio } from '../lib/studio.svelte';

	let { studio }: { studio: Studio } = $props();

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

	async function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const file = input.files?.[0];
		if (file) load(file.name, await file.text());
		input.value = '';
	}
</script>

<div class="import">
	<p class="muted">
		Loads an Equalizer APO, AutoEQ, Peace or squig.link preset as the EQ, with every filter pinned where the preset has it. Unpin filters in the
		table to let the solver move them.
	</p>
	<textarea class="mono" rows="4" placeholder={'Preamp: -6.2 dB\nFilter 1: ON PK Fc 105 Hz Gain -3.1 dB Q 0.70'} bind:value={text} aria-label="Preset text"></textarea>
	<div class="actions">
		<button onclick={() => load('Pasted preset', text)} disabled={!text.trim()}>Load</button>
		<label class="upload">
			<span>Upload a file</span>
			<input type="file" accept=".txt,text/plain" onchange={upload} />
		</label>
	</div>
	{#if error}<p class="error">{error}</p>{/if}
	{#if loadedName}<p class="loaded">Loaded {loadedName}.</p>{/if}
	{#each warnings as warning, i (i)}<p class="warning">{warning}. Pinned at the nearest value it allows.</p>{/each}
</div>

<style>
	.import {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	p {
		margin: 0;
		font-size: var(--text-body);
	}
	textarea {
		width: 100%;
		font-size: var(--text-detail);
		resize: vertical;
	}
	.actions {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.upload {
		position: relative;
		font-size: var(--text-body);
		color: var(--text-secondary);
		cursor: pointer;
		text-decoration: underline;
	}
	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.error {
		color: var(--danger);
	}
	.loaded {
		color: var(--text-secondary);
	}
	.warning {
		color: var(--series-2);
		font-size: var(--text-detail);
	}
</style>
