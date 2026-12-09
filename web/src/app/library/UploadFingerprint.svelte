<script lang="ts">
	// Floats over the page once a file is added, with its fingerprint: what its shape says it is,
	// and the other rows it could be. Picking a row uses that DF, and a row of another kind of
	// headphone moves the file to that workspace. Undo takes the file back off.
	import Dialog from '../ui/Dialog.svelte';
	import FingerprintList from '../ui/FingerprintList.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { rowInUse, type FingerprintRow } from '../../lib/fingerprint';
	import { NO_COMPENSATION, type Library } from '../../lib/library.svelte';
	import type { Sources, Upload } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';
	import { MODE_WORDS } from './modeWords';

	const ONE_OF_KIND = { iem: 'an in-ear', headphones: 'a headphone' };

	let { upload, library, sources, workspaces }: { upload: Upload; library: Library; sources: Sources; workspaces: Workspaces } = $props();

	const item = $derived(library.items.find((each) => each.id === upload.itemId));
	const rows = $derived(sources.fingerprint(upload.source.curve.frequencies, upload.source.curve.values));
	const df = $derived(item?.kind === 'curve' && item.df !== NO_COMPENSATION ? item.df : null);
	const current = $derived(rowInUse(rows, df, deviceMode.category));
	/** The likeliest row, when it's another kind of headphone than this workspace's. */
	const otherKind = $derived(rows[0]?.category && rows[0].category !== deviceMode.category ? rows[0].category : null);

	function pick(row: FingerprintRow) {
		if (row.looks === 'unknown') workspaces.moveUpload('raw');
		else if (row.category && row.category !== deviceMode.category) workspaces.moveUpload(row.category, row.df);
		else if (item) library.chooseDf(item.id, row.df ?? NO_COMPENSATION);
	}

	const close = () => (sources.upload = null);
	function undo() {
		library.remove(upload.itemId);
		close();
	}
</script>

<Dialog icon="fingerprint" heading={upload.source.curve.meta.name} oncancel={close}>
	{#if otherKind && deviceMode.category}
		It looks more like {ONE_OF_KIND[otherKind]} than {ONE_OF_KIND[deviceMode.category]}. Picking its row moves it to {MODE_WORDS[otherKind].products}.
	{:else}
		Its fingerprint, from its shape. A file doesn't say its rig, so pick another row if you know better.
	{/if}
	<FingerprintList {rows} {current} onpick={pick} />
	{#snippet actions()}
		<button class="text-button" onclick={undo}>Undo</button>
		<!-- svelte-ignore a11y_autofocus -->
		<button class="main-button" autofocus onclick={close}>Done</button>
	{/snippet}
</Dialog>
