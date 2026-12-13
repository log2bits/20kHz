<script lang="ts">
	// Where the workspaces sit. There's no box or header around them: the graph runs to the
	// window's edges, and the mode and the workspace's own controls float over its top right as
	// separate buttons, a margin in. Your gear is in the Library.
	import type { Snippet } from 'svelte';
	import ModeSwitch from './ModeSwitch.svelte';
	import { graphScale, type GraphScale } from '../../lib/graphScale.svelte';
	import { deviceMode } from '../../lib/deviceMode.svelte';
	import { provideFrameControls } from './frameControls.svelte';
	import { MARGIN } from '../ui/geometry';
	import { useGear } from '../../lib/gearControl.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';


	let {
		workspaces,
		library,
		sources,
		children,
	}: {
		workspaces: Workspaces;
		library: Library;
		sources: Sources;
		children: Snippet;
	} = $props();

	/** Headphone and IEM switch to their kind. Preference has no speakers, so from them it goes
	 *  to headphones. Raw keeps the kind in use. Gear picked for the old kind is let go. The
	 *  scale is set first, so leaving Preference doesn't carry EQ picks across kinds. */
	function switchMode(mode: GraphScale): void {
		const kindBefore = deviceMode.current;
		graphScale.set(mode);
		if (mode === 'over_ear' || mode === 'iem') workspaces.switchTo(mode === 'iem' ? 'iem' : 'headphones');
		else if (mode === 'preference' && deviceMode.current === 'speakers') workspaces.switchTo('headphones');
		if (deviceMode.current !== kindBefore) gear.unpick();
	}
	const gear = useGear();
	const controls = provideFrameControls();
	let height = $state(0);
	let width = $state(0);
	$effect(() => {
		controls.reach = MARGIN + height;
		controls.span = MARGIN + width;
	});
</script>

<section class="frame">
	<div class="body">{@render children()}</div>
	<div class="toolbar" bind:offsetHeight={height} bind:offsetWidth={width}>
		<ModeSwitch onswitch={switchMode} />
		{@render controls.current?.()}
	</div>
</section>

<style>
	.frame {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		background: var(--surface-0);
	}
	.body {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
	/* Each button floats on its own, with the lit edge and a shadow, a gutter apart. */
	.toolbar {
		position: absolute;
		z-index: 5;
		top: var(--margin);
		right: var(--margin);
		display: flex;
		align-items: center;
		gap: var(--gutter);
		--edge-control: var(--edge), var(--shadow-floating);
		--edge-control-hover: var(--edge-hover), var(--shadow-floating);
	}
	.toolbar :global(.inline) {
		gap: var(--gutter);
	}
</style>
