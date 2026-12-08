<script lang="ts">
	// Turns ear-shift smoothing on and off for every graph, the Library and EQ ones alike. Raw has no
	// kind of ear, so it isn't offered there.
	import Switch from '../ui/Switch.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';

	const NAME = 'Ear-shift smoothing';
</script>

{#if deviceMode.deviceKind}
	<div class="ear-shift">
		<InfoButton title={NAME}>
			<p>A rig has one ear. Real ears move a headphone's peaks and dips up or down in frequency, bigger ears lower and smaller ones higher, so a sharp peak the rig measured lands a little differently for everyone.</p>
			<p><b>{NAME}</b> averages each curve over how far ears move those features, measured at each frequency. For over-ears that's from three headphones on 648 people, and for in-ears from one in-ear in 25 people's ears. A sharp treble spike becomes the wider, lower bump most people hear, and the bass and mids, which ears don't move, stay as measured. It's how the sound percentile scores curves too.</p>
			<p>A curve follows its own Approximate switch. With it off, like a target until you turn it on, the curve is drawn as measured. Bounds stay as they are.</p>
			<p>It only changes how the lines are drawn. The EQ and the scores keep the curves as they are.</p>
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
