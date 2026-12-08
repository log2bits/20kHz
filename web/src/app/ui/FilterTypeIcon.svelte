<script lang="ts">
	// A filter's response drawn small: a bell or a step on a faint 0 dB line, so it reads as a
	// filter rather than a squiggle. Passes have no flat line to sit on.
	import { TYPE_ICONS } from '../../lib/filterKnobs';
	import type { Filter } from '../../lib/types';

	let { type }: { type: Filter['type'] } = $props();

	const ZERO_DB_Y = 9;
	const ON_ZERO_DB: Filter['type'][] = ['peak', 'low_shelf', 'high_shelf'];
</script>

<svg viewBox="0 0 18 12" aria-hidden="true">
	{#if ON_ZERO_DB.includes(type)}<line class="zero" x1="1" x2="17" y1={ZERO_DB_Y} y2={ZERO_DB_Y} />{/if}
	<path d={TYPE_ICONS[type]} />
</svg>

<style>
	svg {
		display: block;
		width: 15px;
		height: 10px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.zero {
		stroke-width: 1;
		opacity: 0.35;
	}
</style>
