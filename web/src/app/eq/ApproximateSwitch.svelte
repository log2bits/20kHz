<script lang="ts">
	// Whether Auto EQ fits the measurement and the target as most listeners hear them or exactly
	// as measured. It's one switch for both, since both reach the same listener's ears. Turning it
	// on or off turns the graphs' ear-shift smoothing with it, so the lines show what's fit.
	// Speakers have no kind of headphone to know whose ears to use, so the switch is grayed out there.
	import InfoButton from '../ui/InfoButton.svelte';
	import Switch from '../ui/Switch.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { HeadphoneKind } from '../../lib/types';

	const LABEL = 'Approximate';
	const HELP = 'Fits both curves as most listeners hear them. Off, they are fit exactly as measured.';
	const NO_EARS_REASON = 'Speakers are drawn as measured, with no kind of headphone to know whose ears to use. This changes nothing here.';
	const WHAT_IT_DOES: Record<HeadphoneKind, string> = {
		over_ear: "averaged over how listeners' ears move their peaks and dips, from three open-back headphones measured on 648 people, taken off and put back on between fits",
		iem: 'averaged over how ear canals and insertion depth move their peaks and dips, mostly in the treble, from one in-ear measured at 25 people\'s eardrums, reinserted 5 times each (the Hearpiece database by Denk and Kollmeier)',
	};

	let { library }: { library: Library } = $props();

	const earKind = $derived(library.earKind());
</script>

<div class="list-row approximate" class:off={!earKind} title={earKind ? HELP : NO_EARS_REASON}>
	<span class="label">{LABEL}</span>
	<InfoButton title="Approximate or exact">
		{#if earKind}
			<p>Approximate fits the headphone and the target as most listeners hear them. Before the EQ fits them, both are {WHAT_IT_DOES[earKind]}. Then they're smoothed by 1 ERB, how finely the ear tells frequencies apart, from about 1/6 octave in the treble to an octave in the deep bass. So a sharp treble peak becomes the wider bump most people hear, and the EQ doesn't chase it.</p>
			<p>Off, both are fit exactly as measured, every wiggle included. Use that for curves measured in your own ears, or to match two curves as closely as the filters can.</p>
			<p>It turns ear-shift smoothing on the graph on and off with it, so the lines show what the EQ fits.</p>
		{:else}
			<p>{NO_EARS_REASON}</p>
		{/if}
	</InfoButton>
	<span class="end toggle"><Switch label={LABEL} checked={library.approximate} disabled={!earKind} onchange={(on) => library.setApproximate(on)} /></span>
</div>

<style>
	/* Its label lines up with the fields' labels, and its switch ends where their controls do. */
	.approximate {
		gap: var(--gap);
		padding-right: 0;
		color: var(--text-quiet);
	}
	.off .label {
		color: var(--text-off);
	}
	.toggle {
		display: flex;
	}
</style>
