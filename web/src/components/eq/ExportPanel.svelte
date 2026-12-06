<script lang="ts">
	// The EQ as text for an EQ app, to copy or download.
	import Panel from '../../ui/Panel.svelte';
	import SelectField from '../../ui/SelectField.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import { exportPreset, type ExportFormat } from '../../lib/core';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	let { studio, anchor, open = $bindable(false) }: { studio: Studio; anchor: HTMLElement | null; open?: boolean } = $props();

	const FORMATS: { value: ExportFormat; label: string; extension: string }[] = [
		{ value: 'apo', label: 'Equalizer APO, Peace, squig.link', extension: 'txt' },
		{ value: 'graphic_eq', label: 'Wavelet GraphicEQ', extension: 'txt' },
		{ value: 'table', label: 'Table for typing in', extension: 'txt' },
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
		const extension = FORMATS.find((candidate) => candidate.value === format)?.extension ?? 'txt';
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
		link.download = `${name} ${format}.${extension}`;
		link.click();
		URL.revokeObjectURL(link.href);
	}
</script>

<Panel floating title="Export" help="export" bind:open {anchor} placeKey="export" width={400}>
	<SelectField label="For" value={format} choices={FORMATS} onchange={(value) => (format = value as ExportFormat)} />
	{#if text}
		<textarea class="mono" readonly rows="9" value={text} aria-label="The EQ as text"></textarea>
	{:else}
		<p class="panel-note">The export shows up here once there's a solve.</p>
	{/if}
	{#snippet actions()}
		<IconButton icon={copied ? 'check' : 'copy'} label={copied ? 'Copied' : 'Copy'} disabled={!text} onclick={copy} />
		<IconButton icon="download" label="Download" title="Download as a file" disabled={!text} onclick={download} />
	{/snippet}
</Panel>

<style>
	textarea {
		font-size: var(--text-small);
		white-space: pre;
	}
</style>
