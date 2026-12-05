<script lang="ts">
	import { exportPreset, type ExportFormat } from '../lib/core';
	import { isIdle } from '../lib/studio.svelte';
	import type { Solution } from '../lib/types';

	let { solution, sampleRate, name }: { solution: Solution; sampleRate: number; name: string } = $props();

	const FORMATS: { id: ExportFormat; label: string; extension: string }[] = [
		{ id: 'apo', label: 'Equalizer APO / Peace / squig.link', extension: 'txt' },
		{ id: 'graphic_eq', label: 'Wavelet GraphicEQ', extension: 'txt' },
		{ id: 'table', label: 'Table for typing in', extension: 'txt' },
	];
	const COPIED_MS = 1200;

	let format = $state<ExportFormat>('apo');
	let copied = $state(false);

	/** Unused filters are left out. At 0 dB they'd do nothing anyway. */
	const usedFilters = $derived(solution.filters.filter((filter) => !isIdle(filter)));
	const text = $derived(exportPreset({ preamp: solution.preamp, filters: usedFilters }, format, sampleRate));

	async function copy() {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}

	function download() {
		const chosen = FORMATS.find((f) => f.id === format)!;
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		link.download = `${name || 'eq'} ${format}.${chosen.extension}`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<div class="export">
	<div class="tabs" role="tablist">
		{#each FORMATS as option (option.id)}
			<button role="tab" aria-selected={format === option.id} class:active={format === option.id} onclick={() => (format = option.id)}>
				{option.label}
			</button>
		{/each}
	</div>
	<textarea class="mono" readonly rows="8" value={text}></textarea>
	<div class="actions">
		<button onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
		<button onclick={download}>Download</button>
	</div>
</div>

<style>
	.export {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.tabs button {
		font-size: var(--text-detail);
	}
	.tabs .active {
		border-color: var(--after);
		color: var(--text);
	}
	textarea {
		width: 100%;
		font-size: var(--text-detail);
		resize: vertical;
		white-space: pre;
	}
	.actions {
		display: flex;
		gap: 6px;
	}
</style>
