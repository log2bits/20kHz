<script lang="ts">
	// What sits on the plot's top right corner: how the graph draws its curves, on graphs that
	// offer it, and a View menu with the live spectrum, ear-shift smoothing and saving the graph
	// as a picture. It's on the plot so the graph reaches the top of the window, and a saved
	// picture leaves it out.
	import EarShiftSwitch from './EarShiftSwitch.svelte';
	import Switch from '../ui/Switch.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Popover from '../ui/Popover.svelte';
	import Icon from '../ui/Icon.svelte';
	import { savePng, saveSvg } from '../../lib/imageExport';
	import { GRAPH_SCALE_CHOICES, graphScale } from '../../lib/graphScale.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { plot, filename, player, scaled = false }: { plot: HTMLElement | null; filename: string; player: Player; scaled?: boolean } = $props();

	const VIEW_WIDTH = 260;

	let viewButton = $state<HTMLButtonElement | null>(null);
	let viewOpen = $state(false);
</script>

<div class="graph-corner">
	{#if scaled && graphScale.offered}
		<Segmented label="How the graph draws curves" value={graphScale.current} choices={GRAPH_SCALE_CHOICES} onchange={(scale) => graphScale.set(scale)} />
	{/if}
	<button bind:this={viewButton} class="view" class:open={viewOpen} onclick={() => (viewOpen = !viewOpen)}>View <Icon name="chevronDown" size={12} /></button>
</div>

<Popover bind:open={viewOpen} anchor={viewButton} side="below" label="View" width={VIEW_WIDTH}>
	<div class="options">
		<Switch checked={player.spectrumShown} label="Live spectrum" onchange={(on) => player.showSpectrum(on)}>
			<span title="Live spectrum of the audio after the EQ">Live spectrum</span>
		</Switch>
		<EarShiftSwitch />
	</div>
	<div class="saves">
		<button class="text" disabled={!plot} title="A picture of the graph as it looks now, at twice the size" onclick={() => plot && void savePng(plot, filename)}>Save as PNG</button>
		<button class="text" disabled={!plot} title="The graph as a drawing you can scale and edit" onclick={() => plot && saveSvg(plot, filename)}>Save as SVG</button>
	</div>
</Popover>

<style>
	.graph-corner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 4px 4px 4px 8px;
		border-radius: 6px;
		background: var(--surface-0);
	}
	.view {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		border: 0;
		background: none;
		color: var(--text-quiet);
		font-size: var(--size-body);
	}
	.view:hover,
	.view.open {
		color: var(--text-main);
	}
	.options {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.saves {
		display: flex;
		gap: 16px;
		margin-top: 12px;
		padding-top: 10px;
		border-top: 1px solid var(--line-soft);
	}
	.text {
		border: 0;
		padding: 0;
		background: none;
		color: var(--accent);
		font-size: var(--size-body);
	}
	.text:disabled {
		color: var(--text-off);
	}
</style>
