<script lang="ts">
	// The Nodes workspace: the same project as the Library and EQ drawn as a graph. The top level
	// is the audio path. An EQ node and the Library open as groups with their curve work inside,
	// and a breadcrumb leads back. Nodes to add on the left, the canvas in the middle, and the
	// picked node's settings on the right.
	import GraphPreview from './GraphPreview.svelte';
	import NodeCanvas from './NodeCanvas.svelte';
	import Icon from '../ui/Icon.svelte';
	import NodeInspector from './NodeInspector.svelte';
	import AudioNodeInspector from './AudioNodeInspector.svelte';
	import { audioLevel } from './audioLevel';
	import { audioPaletteGroups } from './audioPalette';
	import { keyOf, soundsOf } from '../../lib/audio/soundList';
	import type { AudioGraph } from '../../lib/audioGraph.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Presets } from '../../lib/presets.svelte';
	import type { ProjectNode } from './projectGraph';
	import type { GoalChoices } from '../eq/goalChoices.svelte';
	import NodePalette from './NodePalette.svelte';
	import { removeStep } from './nodeActions';
	import { paletteGroups } from './paletteEntries';
	import { originKey } from '../../lib/origin';
	import { projectGraph, STEP_ORDER, type StepKind } from './projectGraph';
	import type { NodeView } from './nodeView.svelte';
	import type { Library, LibraryItem } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import { isIdle, type Studio } from '../../lib/studio.svelte';

	const PERCENT = 100;

	let {
		library,
		sources,
		studio,
		setup,
		goals,
		audioGraph,
		presets,
		player,
		view,
		onworkspace,
	}: { library: Library; sources: Sources; studio: Studio; setup: Setup; goals: GoalChoices; audioGraph: AudioGraph; presets: Presets; player: Player; view: NodeView; onworkspace: (workspace: 'curves' | 'eq') => void } = $props();

	let fileInput = $state<HTMLInputElement | null>(null);

	function isTarget(item: LibraryItem): boolean {
		if (item.id === library.eq.targetId) return true;
		return sources.searchEntries.find((entry) => entry.id === originKey(item.origin))?.kind === 'target';
	}

	const LEVEL_NAMES = { audio: 'Audio', eq: 'EQ', library: 'Library' } as const;
	const playerSource = $derived(soundsOf(player).find((sound) => sound.key === keyOf(player.source))?.title ?? '');
	/** The EQ node that was opened, for the breadcrumb. */
	let openedEqName = $state('');

	const graph = $derived(
		view.level === 'audio'
			? audioLevel({ audioGraph, presets, playerSource, curveCount: library.items.length })
			: projectGraph(
					{
						library,
						isTarget,
						addedAdjusts: view.addedAdjusts,
						eq: {
							filters: studio.solution ? studio.solution.filters.filter((filter) => !isIdle(filter)).length : null,
							errorAfter: studio.report?.after_stats.error_sd_db ?? null,
							software: setup.profile?.name ?? null,
						},
					},
					view.level,
				),
	);
	const pickedAudioNode = $derived(view.level === 'audio' ? audioGraph.find(view.pickedId) : undefined);

	function open(node: ProjectNode) {
		if (!node.opens) return;
		openedEqName = node.opens === 'eq' ? node.name : '';
		view.open(node.opens);
	}
	const picked = $derived(graph.nodes.find((node) => node.id === view.pickedId));
	const pickedItem = $derived(picked?.itemId ? library.find(picked.itemId) : undefined);

	const groups = $derived(
		view.level === 'audio'
			? audioPaletteGroups(audioGraph, view.pickedId, (id) => (view.pickedId = id), () => view.tidy())
			: paletteGroups({
			library,
			sources,
			compensations: sources.pickableCompensations,
			item: pickedItem,
			pick: (id) => (view.pickedId = id),
			openCurves: () => onworkspace('curves'),
			pickFile: () => fileInput?.click(),
			addAdjust: (itemId) => view.addAdjust(itemId),
			openEq: () => view.open('eq'),
		}),
	);

	function stepRemoved(itemId: string, step: StepKind) {
		if (step === 'adjust') view.forgetAdjust(itemId);
		view.pickedId = null;
	}

	/** Delete or Backspace takes the picked step out. Sources are removed from their settings. */
	function keyDown(event: KeyboardEvent) {
		if (event.key !== 'Delete' && event.key !== 'Backspace') return;
		if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
		if (!picked || !pickedItem || !(STEP_ORDER as string[]).includes(picked.kind)) return;
		const step = picked.kind as StepKind;
		removeStep(library, pickedItem, step);
		stepRemoved(pickedItem.id, step);
	}
</script>

<svelte:window onkeydown={keyDown} />

<NodePalette {groups} />
<main class="center">
	<div class="bar title-row">
		<nav class="inline" aria-label="Groups">
			<button class="control quiet crumb" class:here={view.level === 'audio'} onclick={() => view.open('audio')}>Audio</button>
			{#if view.level !== 'audio'}
				<Icon name="chevronRight" size={12} />
				<span class="crumb here">{view.level === 'eq' && openedEqName ? openedEqName : LEVEL_NAMES[view.level]}</span>
			{/if}
		</nav>
		<span class="end aside small">{graph.nodes.length} nodes</span>
		<button class="control quiet small" title="Put every node back in its column and reset the zoom" onclick={() => view.tidy()}>Tidy</button>
		<span class="aside small numbers zoom">{Math.round(view.zoom * PERCENT)}%</span>
	</div>
	<div class="canvas">
		<NodeCanvas {graph} {view} {player} onopen={open} />
		{#if view.level !== 'audio'}<GraphPreview {library} />{/if}
		{#if view.level !== 'audio' && library.items.length === 0}
			<p class="empty">No curves yet. Add one from the library, or drop a file here.</p>
		{/if}
	</div>
</main>
{#if view.level === 'audio' && pickedAudioNode}
	<AudioNodeInspector node={pickedAudioNode} {audioGraph} {presets} onopen={() => open({ ...picked!, opens: 'eq' })} />
{:else}
<NodeInspector node={picked} {library} level={view.level} {sources} {studio} {setup} {goals} compensations={sources.pickableCompensations} nodeCount={graph.nodes.length} onstepremoved={stepRemoved} />
{/if}
<input bind:this={fileInput} type="file" multiple hidden onchange={(event) => sources.addFiles(event.currentTarget.files ?? [])} />

<style>
	.center {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	/* The toolbar over the canvas, a margin in from its edges. */
	.bar {
		flex: none;
		padding: var(--margin) var(--margin) 0;
		color: var(--text-quiet);
	}
	.small {
		font-size: var(--size-small);
		font-weight: 400;
	}
	.zoom {
		min-width: 40px;
		padding-right: var(--inset);
		text-align: right;
	}
	.crumb {
		font-weight: 600;
	}
	/* The level you're in, which isn't a button, has its text where a button's would be. */
	span.crumb {
		padding: 0 var(--inset);
	}
	.crumb.here {
		color: var(--text-main);
	}
	.canvas {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.empty {
		position: absolute;
		left: 50%;
		top: 40%;
		transform: translateX(-50%);
		margin: 0;
		color: var(--text-quiet);
		pointer-events: none;
	}
</style>
