<script lang="ts">
	// Turns ear-shift smoothing on and off for every graph, the Library and EQ ones alike. Raw and
	// speakers have no kind of ear, so it isn't offered there.
	import Switch from '../ui/Switch.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';

	const NAME = 'Ear-shift smoothing';
</script>

{#if deviceMode.headphoneKind}
	<div class="ear-shift">
		<InfoButton title={NAME}>
			<p>A rig has one ear. Real ears move a headphone's peaks and dips up or down in frequency, bigger ears lower and smaller ones higher, so a sharp peak the rig measured lands a little differently for everyone.</p>
			<p><b>{NAME}</b> averages each curve over how far ears move those features, measured at each frequency. For over-ears that's from three headphones on 648 people, and for in-ears from one in-ear in 25 people's ears. Then it smooths each curve by 1 ERB, how finely the ear tells frequencies apart, about 1/6 octave in the treble and an octave in the deep bass. A sharp treble spike becomes the wider, lower bump most people hear. The sound percentile averages over the same ear shifts.</p>
			<p>It's drawn on every curve, targets and bounds included, so they all compare the same way.</p>
			<p>It only changes how the lines are drawn. The EQ follows each curve's Approximate switch instead, and the scores keep the curves as they are.</p>
		</InfoButton>
		<Switch checked={earShiftSmoothing.on} label={NAME} onchange={(on) => earShiftSmoothing.set(on)}><span class="name">{NAME}</span></Switch>
	</div>
{/if}

<style>
	.ear-shift {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.name {
		color: var(--text-quiet);
	}
</style>
