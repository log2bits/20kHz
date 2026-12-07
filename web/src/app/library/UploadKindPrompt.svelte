<script lang="ts">
	// Floats over the page when a file you added looks like it's from another kind of headphone than the
	// workspace it went into. It can move there, or to Raw, or stay.
	import Dialog from '../ui/Dialog.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS } from './modeWords';
	import type { UploadKind } from '../../lib/sources.svelte';

	let { upload, onmove, onstay }: { upload: UploadKind; onmove: (mode: 'iem' | 'headphones' | 'raw') => void; onstay: () => void } = $props();
	const LOOKS_LIKE = { iem: 'an in-ear', headphones: 'headphones' };
	const words = $derived(MODE_WORDS[upload.looksLike]);
	const current = $derived(MODE_WORDS[deviceMode.current]);
	const name = $derived(upload.source.curve.meta.name);
</script>

<Dialog icon={words.icon} heading="This looks like {LOOKS_LIKE[upload.looksLike]}" oncancel={onstay}>
	An analysis of its shape says {name} was measured on {LOOKS_LIKE[upload.looksLike]}, {upload.sureness}% sure. Its DF depends on
	that, so it belongs in the {words.noun} workspace.
	{#snippet actions()}
		<button class="text-button" onclick={onstay}>Keep in {current.noun}</button>
		{#if deviceMode.current !== 'raw'}
			<button class="text-button" onclick={() => onmove('raw')}>Move to raw</button>
		{/if}
		<!-- svelte-ignore a11y_autofocus -->
		<button class="main-button" autofocus onclick={() => onmove(upload.looksLike)}>Move to {words.noun}</button>
	{/snippet}
</Dialog>
