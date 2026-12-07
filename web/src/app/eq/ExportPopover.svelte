<script lang="ts">
	// The EQ as text for an EQ app, to copy or download.
	import Field from '../ui/Field.svelte';
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import { exportPreset, type ExportFormat } from '../../lib/core';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const FORMATS: { value: ExportFormat; label: string }[] = [
		{ value: 'apo', label: 'Equalizer APO, Peace, squig.link' },
		{ value: 'graphic_eq', label: 'Wavelet GraphicEQ' },
		{ value: 'table', label: 'Table for typing in' },
	];
	const COPIED_MS = 1200;
	const FALLBACK_NAME = 'eq';

	let format = $state<ExportFormat>('apo');
	let copied = $state(false);

	const name = $derived(studio.inputs.measurement?.meta.name || FALLBACK_NAME);
	const text = $derived.by(() => {
		const solution = studio.solution;
		const profile = studio.inputs.profile;
		if (!solution || !profile) return '';
		// Unused filters are left out. At 0 dB they'd do nothing anyway.
		return exportPreset({ preamp: solution.preamp, filters: solution.filters.filter((filter) => !isIdle(filter)) }, format, profile.sample_rate);
	});

	async function copy() {
		await navigator.clipboard.writeText(text);
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}

	function download() {
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		link.download = `${name} ${format}.txt`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<Popover bind:open {anchor} label="Export the EQ" width={380}>
	<div class="title">Export</div>
	<Field label="For">
		<select aria-label="Format" value={format} onchange={(event) => (format = event.currentTarget.value as ExportFormat)}>
			{#each FORMATS as choice (choice.value)}<option value={choice.value}>{choice.label}</option>{/each}
		</select>
	</Field>
	{#if text}
		<textarea class="numbers" readonly rows="9" value={text} aria-label="The EQ as text"></textarea>
		<div class="actions">
			<button class="text-button" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copied' : 'Copy'}</button>
			<button class="text-button" onclick={download}><Icon name="download" size={14} />Download</button>
		</div>
	{:else}
		<p class="note">The export shows up here once the EQ is solved.</p>
	{/if}
</Popover>

<style>
	.title {
		font-weight: 600;
		margin-bottom: 4px;
	}
	textarea {
		width: 100%;
		margin-top: 6px;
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
	.note {
		margin: 6px 0 0;
		color: var(--text-quiet);
	}
</style>
