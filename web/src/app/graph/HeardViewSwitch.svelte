<script lang="ts">
	// Draws every graph's curves as measured or as most listeners hear them, shared by the DB
	// and EQ graphs. Raw has no kind of ear, so it isn't offered there.
	import Segmented from '../ui/Segmented.svelte';
	import InfoButton from '../ui/InfoButton.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { heardView } from '../../lib/heardView.svelte';

	type View = 'measured' | 'heard';
	const CHOICES: { value: View; label: string }[] = [
		{ value: 'measured', label: 'As measured' },
		{ value: 'heard', label: 'As most hear it' },
	];
</script>

{#if deviceMode.deviceKind}
	<div class="heard-view">
		<Segmented label="How curves are drawn" value={heardView.on ? 'heard' : 'measured'} choices={CHOICES} onchange={(view) => heardView.set(view === 'heard')} />
		<InfoButton title="As most hear it">
			<p>Ears move a headphone's peaks and dips. Bigger ears put them lower and smaller ones higher, so a sharp peak the rig measured lands a little differently for everyone.</p>
			<p><b>As most hear it</b> averages each curve over how 648 people's ears moved those peaks, and for in-ears over how ear canals and fit move the treble. A sharp spike becomes the wider, lower bump most people hear. It's how the sound percentile scores curves too.</p>
			<p>A curve follows its own Approximate switch. With it off, like a target until you turn it on, the curve is drawn as measured. Bounds stay as they are.</p>
			<p>It only changes how the lines are drawn. The EQ and the scores keep the curves as they are.</p>
		</InfoButton>
	</div>
{/if}

<style>
	.heard-view {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 3px 3px 6px;
	}
</style>
