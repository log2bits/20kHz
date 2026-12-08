<script lang="ts">
	// Whether the EQ fits a curve as most listeners hear it or exactly as measured, set for the
	// curve being EQ'd and the target on their own. A target measured in your own ears can be
	// EQ'd toward from a rig measurement. Raw has no kind of headphone to know whose ears to
	// use, so the switch is grayed out there and its hover says why. Before a curve is picked
	// it stays in its place, grayed out at the setting a new curve gets.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Switch from '../ui/Switch.svelte';
	import type { Library, LineItem } from '../../lib/library.svelte';
	import type { DeviceKind } from '../../lib/types';

	const LABEL = 'Approximate';
	const HELP = 'Fits the curve as most listeners hear it. Turn it off for a curve measured in your own ears.';
	const NO_EARS_REASON = 'Raw draws curves as measured, with no kind of headphone to know whose ears to use. This changes nothing here.';
	const WHAT_IT_DOES: Record<DeviceKind, string> = {
		over_ear: "it's averaged over how listeners' ears move its peaks and dips, from three open-back headphones measured on 648 people, taken off and put back on between fits",
		iem: "it's averaged over how ear canals and insertion depth move its peaks and dips, mostly in the treble, from one in-ear measured at 25 people's eardrums, reinserted 5 times each (the Hearpiece database by Denk and Kollmeier)",
	};

	let { library, curve, defaultOn = true }: { library: Library; curve: LineItem | undefined; defaultOn?: boolean } = $props();

	const NOTHING_PICKED = 'Pick a curve first.';
	const earKind = $derived(library.earKind());
	const usable = $derived(earKind !== null && curve !== undefined);
	const hover = $derived(!earKind ? NO_EARS_REASON : curve ? HELP : NOTHING_PICKED);

	let detailsButton = $state<HTMLButtonElement | null>(null);
	let showDetails = $state(false);
</script>

<div class="approximate" class:off={!usable} title={hover}>
	<span class="label">{LABEL}</span>
	<button bind:this={detailsButton} class="bare-icon" aria-label="What approximate does" title="What approximate does" onclick={() => (showDetails = !showDetails)}><Icon name="info" size={14} /></button>
	<span class="spacer"></span>
	<Switch label={LABEL} checked={curve?.answers.accountsForEars ?? defaultOn} disabled={!usable} onchange={(accountsForEars) => curve && library.change(curve.id, { answers: { accountsForEars } })} />
</div>

<Popover bind:open={showDetails} anchor={detailsButton} label="What approximate does" width={340}>
	<div class="title">Approximate or exact</div>
	{#if earKind}
		<p class="note">Approximate fits the curve as most listeners hear it. Before the EQ fits it, {WHAT_IT_DOES[earKind]}. So a sharp treble peak becomes the wider bump most people hear.</p>
		<p class="note">Exact fits the curve as measured. Use it for a curve measured in your own ears, like with in-ear mics, since your ears are already in it.</p>
	{:else}
		<p class="note">{NO_EARS_REASON}</p>
	{/if}
</Popover>

<style>
	.approximate {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 28px;
		margin-top: 4px;
		color: var(--text-quiet);
	}
	.off .label {
		color: var(--text-off);
	}
	.spacer {
		flex: 1;
	}
	.title {
		font-weight: 600;
		margin-bottom: 6px;
	}
	.note {
		margin: 0 0 6px;
		color: var(--text-quiet);
		line-height: 1.4;
	}
	.note:last-child {
		margin-bottom: 0;
	}
</style>
