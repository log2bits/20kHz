<script lang="ts">
	import { ICONS, type IconName } from './icons';

	let { name, size = 14 }: { name: IconName; size?: number } = $props();
	const icon = $derived(ICONS[name]);
</script>

<svg class="icon" class:thick={'thick' in icon} viewBox="0 0 16 16" width={size} height={size} aria-hidden="true"><path d={icon.path} /></svg>

<style>
	.icon {
		display: block;
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* Dots are zero-length strokes, so a thicker pen draws them as round dots. */
	.thick {
		stroke-width: 2.6;
	}
</style>
