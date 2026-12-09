<script lang="ts">
	// Next to the search: picks your own measurement files to add, the same as dropping them on
	// the graph.
	import Icon from '../ui/Icon.svelte';
	import { CURVE_FILE_TYPES } from '../../lib/loading';
	import type { Sources } from '../../lib/sources.svelte';

	let { sources }: { sources: Sources } = $props();
	let fileInput = $state<HTMLInputElement | null>(null);

	function picked(event: Event & { currentTarget: HTMLInputElement }) {
		void sources.addFiles([...(event.currentTarget.files ?? [])]);
		// So picking the same file again still adds it.
		event.currentTarget.value = '';
	}
</script>

<button class="add-file" aria-label="Add your own measurement file" title="Add your own measurement file. You can also drop it on the graph." onclick={() => fileInput?.click()}>
	<Icon name="upload" size={16} />
</button>
<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={picked} />

<style>
	.add-file {
		flex: none;
		width: 32px;
		height: 32px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		background: var(--field);
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		color: var(--text-quiet);
	}
	.add-file:hover {
		color: var(--text-main);
		border-color: var(--line-strong);
	}
</style>
