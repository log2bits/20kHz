<script lang="ts">
	// The rounded frame the workspaces that show one kind of product sit in. Its header has the
	// kinds on the left and the shown workspace's own controls on the right. Workspaces that work
	// with any kind, like Nodes, have no frame, so the frame itself says the kind matters here.
	import type { Snippet } from 'svelte';
	import KindTabs from './KindTabs.svelte';
	import GearTabs from '../gear/GearTabs.svelte';
	import { provideFrameControls } from './frameControls.svelte';
	import { useGear } from '../../lib/gearControl.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Workspaces } from '../../lib/workspaces.svelte';

	let {
		workspaces,
		library,
		sources,
		onmeasure,
		oneq,
		children,
	}: { workspaces: Workspaces; library: Library; sources: Sources; onmeasure: () => void; oneq: () => void; children: Snippet } = $props();
	const gear = useGear();
	const controls = provideFrameControls();
</script>

<section class="frame">
	<header>
		<KindTabs
			dimmed={gear.gear.picked !== null}
			onswitch={(mode) => {
				gear.unpick();
				workspaces.switchTo(mode);
			}}
		/>
		<GearTabs control={gear} {library} {sources} {onmeasure} {oneq} />
		<div class="controls">{@render controls.current?.()}</div>
	</header>
	<div class="body">{@render children()}</div>
</section>

<style>
	.frame {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		margin: var(--frame-gap) var(--frame-gap) var(--frame-gap) 0;
		border: 1px solid var(--line-strong);
		border-radius: var(--frame-radius);
		overflow: hidden;
		background: var(--surface-0);
	}
	header {
		height: var(--frame-header-height);
		flex: none;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 12px 0 16px;
		background: var(--surface-1);
		border-bottom: 1px solid var(--line-soft);
	}
	.controls {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.body {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
	}
</style>
