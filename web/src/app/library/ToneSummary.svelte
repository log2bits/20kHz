<script lang="ts">
	// The tone part of a stats card: the tiny graph, the label reviewers would use and a plain
	// line. The tone takes a moment to work out, so its space is held until then.
	import ToneGraph from './ToneGraph.svelte';
	import { soundProfile } from '../../lib/soundProfile';
	import type { ToneCurve } from '../../lib/soundPercentile';

	let { load, width }: { load: () => Promise<ToneCurve | null>; width: number } = $props();

	let tone = $state.raw<ToneCurve | null | undefined>(undefined);
	$effect(() => {
		let current = true;
		load().then((loaded) => current && (tone = loaded));
		return () => (current = false);
	});
	const profile = $derived(tone ? soundProfile(tone) : null);
</script>

{#if tone === undefined}
	<div class="waiting">Working out how it sounds...</div>
{:else if tone && profile}
	<ToneGraph {tone} bands={profile.bands} {width} />
	<div class="label">{profile.label}</div>
	<p class="line">{profile.line}</p>
{/if}

<style>
	.waiting {
		height: 74px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.label {
		margin-top: 6px;
		font-weight: 600;
	}
	/* Drawn like the percentile line under the card's name. */
	.line {
		margin: 2px 0 0;
		color: var(--text-quiet);
	}
</style>
