<script lang="ts">
	import { TYPE_ICONS } from '../lib/filterKnobs';
	import type { Filter } from '../lib/types';

	let { type }: { type: Filter['type'] } = $props();
</script>

<svg viewBox="0 0 18 12" aria-hidden="true"><path d={TYPE_ICONS[type]} /></svg>

<style>
	svg {
		display: block;
		width: 15px;
		height: 10px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
</style>
