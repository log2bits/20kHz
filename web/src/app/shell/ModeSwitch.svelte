<script lang="ts">
	// The app's mode, as a floating button over the graph's top right on every screen: Preference,
	// Headphone, IEM or Raw. It picks what the graphs draw against and which kinds they show, and
	// in turn the kind in use, which the EQ works on. Ear-shift smoothing sits at the foot of its
	// menu, since it changes every view too.
	import MenuButton from '../ui/MenuButton.svelte';
	import EarShiftSwitch from '../graph/EarShiftSwitch.svelte';
	import { GRAPH_SCALE_CHOICES, graphScale, type GraphScale } from '../../lib/graphScale.svelte';
	import type { DeviceIconName } from '../ui/icons';

	const ICONS: Partial<Record<GraphScale, DeviceIconName>> = { over_ear: 'headphones', iem: 'inEar' };
	const choices = GRAPH_SCALE_CHOICES.map((choice) => ({ ...choice, icon: ICONS[choice.value] }));

	let { onswitch }: { onswitch: (mode: GraphScale) => void } = $props();
</script>

<MenuButton label="Mode" value={graphScale.current} {choices} onchange={onswitch} width={340}>
	{#snippet footer()}<EarShiftSwitch />{/snippet}
</MenuButton>
