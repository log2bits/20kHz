<script lang="ts">
	// Shown when a file you added looks like it's from another kind of headphone than the
	// workspace it went into. It can move there, or to Raw, or stay.
	import Prompt from '../ui/Prompt.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { MODE_WORDS } from './modeWords';
	import type { UploadKind } from '../../lib/sources.svelte';

	let { upload, onmove, onstay }: { upload: UploadKind; onmove: (mode: 'iem' | 'headphones' | 'raw') => void; onstay: () => void } = $props();
	const LOOKS_LIKE = { iem: 'an in-ear', headphones: 'headphones' };
	const words = $derived(MODE_WORDS[upload.looksLike]);
	const current = $derived(MODE_WORDS[deviceMode.current]);
	const name = $derived(upload.source.curve.meta.name);
</script>

<Prompt icon={words.icon} heading="This looks like {LOOKS_LIKE[upload.looksLike]}">
	An analysis of its shape says {name} was measured on {LOOKS_LIKE[upload.looksLike]}, {upload.sureness}% sure. Its DF depends on
	that, so it belongs in the {words.noun} workspace.
	{#snippet actions()}
		<button class="main-button" onclick={() => onmove(upload.looksLike)}>Move to {words.noun}</button>
		{#if deviceMode.current !== 'raw'}
			<button class="text-button" onclick={() => onmove('raw')}>Move to raw</button>
		{/if}
		<button class="text-button" onclick={onstay}>Keep in {current.noun}</button>
	{/snippet}
</Prompt>
