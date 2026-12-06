<script lang="ts">
	// Bounds from two files of your own, an upper and a lower curve.
	import Panel from '../../ui/Panel.svelte';
	import FileButton from '../../ui/FileButton.svelte';
	import IconButton from '../../ui/IconButton.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import type { Sources } from '../../lib/sources.svelte';

	let { sources, anchor, open = $bindable(false) }: { sources: Sources; anchor: HTMLElement | null; open?: boolean } = $props();

	let upper = $state<File[]>([]);
	let lower = $state<File[]>([]);

	const names = (files: File[]) => (files.length > 0 ? files.map((file) => file.name).join(', ') : 'None picked');

	async function add() {
		await sources.addBounds(upper, lower);
		upper = [];
		lower = [];
		open = false;
	}
</script>

<Panel floating title="Add bounds" help="bounds" bind:open {anchor} placeKey="bounds" width={320}>
	<div class="pick">
		<FileButton label="Upper" accept={CURVE_FILE_TYPES} onfiles={(files) => (upper = files)} />
		<span class="file-name" class:muted={upper.length === 0}>{names(upper)}</span>
	</div>
	<div class="pick">
		<FileButton label="Lower" accept={CURVE_FILE_TYPES} onfiles={(files) => (lower = files)} />
		<span class="file-name" class:muted={lower.length === 0}>{names(lower)}</span>
	</div>
	{#snippet actions()}
		<IconButton icon="plus" label="Add the bounds" disabled={upper.length === 0 || lower.length === 0} onclick={add} />
	{/snippet}
</Panel>

<style>
	.pick {
		display: grid;
		grid-template-columns: 72px minmax(0, 1fr);
		align-items: center;
		gap: var(--space-inline);
	}
	.pick :global(.file-button) {
		justify-content: center;
	}
	.file-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
