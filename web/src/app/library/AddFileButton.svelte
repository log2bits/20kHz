<script lang="ts">
	// Under My files' tab: picks your own measurement or target files, saved to My files and put
	// on the graph, the same as dropping them on the graph.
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

<button class="control add-file" title="Add your own measurement or target file. You can also drop it on the graph. REW exports work, as does any text file of frequency and dB." onclick={() => fileInput?.click()}>
	<Icon name="upload" size={15} />
	Add a file
</button>
<input bind:this={fileInput} type="file" multiple accept={CURVE_FILE_TYPES} hidden onchange={picked} />

<style>
	.add-file {
		width: 100%;
		justify-content: center;
	}
</style>
