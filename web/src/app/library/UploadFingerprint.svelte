<script lang="ts">
	// Floats over the page once a file is added, with what its fingerprint makes of it: the kind
	// of product, whether its DF is already off, and its rig. Changing the kind moves the file to
	// that workspace. Undo takes the file back off.
	import Dialog from '../ui/Dialog.svelte';
	import CurveKindFields from '../ui/CurveKindFields.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources, Upload } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let { upload, library, sources, workspaces }: { upload: Upload; library: Library; sources: Sources; workspaces: Workspaces } = $props();

	const item = $derived(library.items.find((each) => each.id === upload.itemId));
	const close = () => (sources.upload = null);
	function undo() {
		library.remove(upload.itemId);
		close();
	}
</script>

<Dialog icon="fingerprint" heading={upload.source.curve.meta.name} oncancel={close}>
	<p class="lead">A file doesn't say what it is, so its fingerprint read its shape. Change anything it got wrong.</p>
	{#if item?.kind === 'curve'}
		<CurveKindFields {item} {library} {sources} onmove={(mode) => workspaces.moveUpload(mode)} />
	{/if}
	{#snippet actions()}
		<button class="text-button" onclick={undo}>Undo</button>
		<!-- svelte-ignore a11y_autofocus -->
		<button class="main-button" autofocus onclick={close}>Done</button>
	{/snippet}
</Dialog>

<style>
	.lead {
		margin: 0 0 8px;
	}
</style>
