<script lang="ts">
	// Runs Auto EQ once: it fits every filter to the target from scratch, and then they're
	// moved by hand. While it runs it says what it's doing.
	import Icon from '../ui/Icon.svelte';
	import { STAGE_LABELS, type Studio } from '../../lib/studio.svelte';

	let { studio }: { studio: Studio } = $props();

	const solving = $derived(studio.status === 'solving');
	const title = $derived(studio.request ? 'Fit every filter to the target from scratch. You can move them by hand after' : 'Pick a headphone, a target and EQ software first');
</script>

<button class="control auto-eq" disabled={!studio.request || solving} {title} onclick={() => studio.runAutoEq()}>
	<Icon name="wand" size={14} />{solving && studio.shown ? `${STAGE_LABELS[studio.shown.stage]}...` : 'Auto EQ'}
</button>

<style>
	.auto-eq {
		width: 100%;
		justify-content: center;
	}
</style>
