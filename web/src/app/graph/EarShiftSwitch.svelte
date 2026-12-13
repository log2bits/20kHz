<script lang="ts">
	// Turns ear-shift smoothing on and off for every graph, the Library and EQ ones alike. Speakers
	// have no kind of ear, so it isn't offered there.
	import Switch from '../ui/Switch.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { earShiftSmoothing } from '../../lib/earShiftSmoothing.svelte';

	const NAME = 'Ear-shift smoothing';
</script>

{#if deviceMode.headphoneKind}
	<!-- Its own row rather than a labeled Switch, so the (i) beside the box isn't inside a label. -->
	<div class="list-row">
		<!-- The words click the box too, like a label's. The box is the control for keys. -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
		<span class="label" title="On every view" onclick={() => earShiftSmoothing.set(!earShiftSmoothing.on)}>{NAME}</span>
		<span class="end inline">
			<InfoButton title={NAME}>
				<p>A rig has one ear. Real ears move a headphone's peaks and dips up or down in frequency, bigger ears lower and smaller ones higher, so a sharp peak the rig measured lands a little differently for everyone.</p>
				<p><b>{NAME}</b> averages each curve over how far ears move those features, measured at each frequency. For over-ears that's from three headphones on 648 people, and for in-ears from one in-ear in 25 people's ears. Then it smooths each curve by 1 ERB, how finely the ear tells frequencies apart, about 1/6 octave in the treble and an octave in the deep bass. A sharp treble spike becomes the wider, lower bump most people hear. The sound percentile averages over the same ear shifts.</p>
				<p>It's drawn on every curve, targets and bounds included, so they all compare the same way.</p>
				<p>It only changes how the lines are drawn. The EQ follows each curve's Approximate switch instead, and the scores keep the curves as they are.</p>
			</InfoButton>
			<Switch checked={earShiftSmoothing.on} label={NAME} onchange={(on) => earShiftSmoothing.set(on)} />
		</span>
	</div>
{/if}

<style>
	.label {
		cursor: pointer;
	}
	/* Its pills end at the row's edge, like a lone control's. */
	.inline {
		align-items: center;
		gap: var(--icon-gap);
		margin-right: calc(-1 * var(--inset));
	}
</style>
