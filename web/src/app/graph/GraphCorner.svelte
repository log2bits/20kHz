<script lang="ts">
	// What sits on the plot's top right corner: the live spectrum and ear-shift smoothing
	// switches, and the menu to save the graph as a picture. It's on the plot so the graph
	// reaches the top of the window, and a saved picture leaves it out.
	import EarShiftSwitch from './EarShiftSwitch.svelte';
	import ImageMenu from './ImageMenu.svelte';
	import Switch from '../ui/Switch.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { plot, filename, player }: { plot: HTMLElement | null; filename: string; player: Player } = $props();
</script>

<div class="graph-corner">
	<Switch checked={player.spectrumShown} label="Live spectrum" onchange={(on) => player.showSpectrum(on)}>
		<span class="name" title="A lane under the graph showing what the EQ does to what's playing">Spectrum</span>
	</Switch>
	<EarShiftSwitch />
	<ImageMenu {plot} {filename} />
</div>

<style>
	.graph-corner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 4px 4px 4px 8px;
		border-radius: 6px;
		background: var(--surface-0);
	}
	.name {
		color: var(--text-quiet);
	}
</style>
