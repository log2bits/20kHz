<script lang="ts">
	import Planned from './Planned.svelte';
</script>

<div class="tab">
	<p class="muted">Hearing the EQ before you copy it into your app. None of this is built yet.</p>
	<Planned title="Test tracks with live EQ" detail="Play a track or your own file through the current filters." when="Planned" />
	<Planned title="A/B" detail="Switch between EQ on and off at matched loudness." when="Planned" />
	<Planned title="ABX" detail="A blind test to check you can hear the difference." when="Planned" />
	<Planned title="Tone generator" detail="Sine sweeps and tones to find peaks by ear." when="Planned" />
</div>

<style>
	.tab {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	p {
		margin: 0 0 6px;
		font-size: 13px;
	}
</style>
