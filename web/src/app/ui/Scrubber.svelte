<script lang="ts">
	// Where a sound is and how long it runs: a bar to drag, with the time so far under its start
	// and the length under its end, so the times never wrap. The Player and Blind ranking share it.
	import Slider from './Slider.svelte';
	import { clock } from '../shell/clock';

	const STEP_SECONDS = 0.1;

	let { now, length, onseek }: { now: number; length: number; onseek: (seconds: number) => void } = $props();
</script>

<div class="scrubber">
	<Slider value={Math.min(now, length)} min={0} max={length} step={STEP_SECONDS} label="Position" onchange={onseek} />
	<div class="times numbers">
		<span>{clock(now)}</span>
		<span>{clock(length)}</span>
	</div>
</div>

<style>
	.times {
		display: flex;
		justify-content: space-between;
		padding: 0 var(--inset);
		color: var(--text-quiet);
		font-size: var(--size-small);
		white-space: nowrap;
	}
</style>
