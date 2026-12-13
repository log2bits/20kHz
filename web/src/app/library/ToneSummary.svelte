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

<!-- In a card's text column: the graph is `width` wide, inside the text's inset. -->
{#if tone === undefined}
	<div class="tone waiting">Working out how it sounds...</div>
{:else if tone && profile}
	<div class="tone">
		<ToneGraph {tone} bands={profile.bands} {width} />
		<div class="label">{profile.label}</div>
		<p class="line">{profile.line}</p>
	</div>
{/if}

<style>
	.tone {
		display: flex;
		flex-direction: column;
		gap: var(--gap);
		padding: 0 var(--inset);
	}
	/* Holds the graph and its caption's space until the tone is worked out. */
	.waiting {
		height: 76px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.label {
		font-weight: 600;
	}
	/* Drawn like the percentile line under the card's name. */
	.line {
		margin: 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
