<script lang="ts">
	// The EQ as text for an EQ app, to copy or download.
	import Select from '../ui/Select.svelte';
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
	// What's playing, whether Auto EQ made it, it was set by hand or a saved preset loaded it.
	const text = $derived.by(() => {
		const heard = studio.heard;
		const profile = studio.inputs.profile;
		// Unused filters are left out. At 0 dB they'd do nothing anyway.
		const filters = heard?.filters.filter((filter) => !isIdle(filter)) ?? [];
		if (filters.length === 0 || !profile) return '';
		return exportPreset({ preamp: heard!.preamp, filters }, format, profile.sample_rate);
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

<Popover bind:open {anchor} label="Export the EQ" title="Export" width={380}>
	<div class="stack">
		<Field label="For">
			<Select ariaLabel="Format" value={format} choices={FORMATS} onchange={(value) => (format = value as ExportFormat)} />
		</Field>
		{#if text}
			<textarea class="numbers field-box" readonly rows="9" value={text} aria-label="The EQ as text"></textarea>
			<div class="inline">
				<button class="control quiet" onclick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copied' : 'Copy'}</button>
				<button class="control quiet" onclick={download}><Icon name="download" size={14} />Download</button>
			</div>
		{:else}
			<p class="note">Run Auto EQ or add a filter, then export it here.</p>
		{/if}
	</div>
</Popover>

<style>
	textarea {
		width: 100%;
		/* Its first line sits where a one-line field's text would. */
		padding: calc((var(--control) - var(--line)) / 2) var(--inset);
		white-space: pre;
		resize: vertical;
	}
</style>
