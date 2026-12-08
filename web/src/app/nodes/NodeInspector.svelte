<script lang="ts">
	// The picked node's settings on the right, and which curve comes out of it.
	import Section from '../ui/Section.svelte';
	import CurvePopover from '../graph/CurvePopover.svelte';
	import ExportPopover from '../eq/ExportPopover.svelte';
	import GoalSection from '../eq/GoalSection.svelte';
	import type { GoalChoices } from '../eq/goalChoices.svelte';
	import ResultSection from '../eq/ResultSection.svelte';
	import SoftwareSection from '../eq/SoftwareSection.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import StepSettings from './StepSettings.svelte';
	import { NODE_GROUP_COLORS, NODE_KINDS } from './nodeKinds';
	import { removeStep } from './nodeActions';
	import { STEP_ORDER, type ProjectNode, type StepKind } from './projectGraph';
	import { DISPLAY_LABELS, type Display, type Library } from '../../lib/library.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Sources } from '../../lib/sources.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import type { NamedCurve } from '../../lib/types';

	let {
		node,
		library,
		sources,
		studio,
		setup,
		goals,
		compensations,
		nodeCount,
		level,
		onstepremoved,
		onopeneq,
		onopendb,
	}: {
		node: ProjectNode | undefined;
		library: Library;
		sources: Sources;
		studio: Studio;
		setup: Setup;
		goals: GoalChoices;
		compensations: NamedCurve[];
		nodeCount: number;
		level: 'audio' | 'eq' | 'library';
		onstepremoved: (itemId: string, step: StepKind) => void;
		onopeneq: () => void;
		onopendb: () => void;
	} = $props();

	const SHOW_CHOICES: { value: Display; label: string }[] = (['solid', 'faint', 'hidden'] as Display[]).map((value) => ({ value, label: DISPLAY_LABELS[value] }));

	const item = $derived(node?.itemId ? library.find(node.itemId) : undefined);
	const kind = $derived(node ? NODE_KINDS[node.kind] : undefined);
	const step = $derived(node && (STEP_ORDER as string[]).includes(node.kind) ? (node.kind as StepKind) : null);
	const shownCount = $derived(library.items.filter((each) => library.shownAs(each) !== 'hidden').length);

	let exportButton = $state<HTMLButtonElement | null>(null);
	let showExport = $state(false);

	function takeOut() {
		if (!item || !step) return;
		removeStep(library, item, step);
		onstepremoved(item.id, step);
	}
</script>

<aside class="inspector" aria-label="Inspector">
	{#if !node || !kind}
		<Section title="Inspector">
			{#if level === 'audio'}
				<p class="note">This is where sound goes, from inputs through effects to outputs. Pick a node to see its settings, or double-click a group like EQ to open it.</p>
				<p class="note">Dashed nodes need the desktop app. The player and EQ work here in the browser.</p>
			{:else}
				<p class="note">Pick a node to see its settings. Everything here is the same project as the Library and EQ, drawn as a graph.</p>
				<p class="note">{nodeCount} {nodeCount === 1 ? 'node' : 'nodes'}, {shownCount} {shownCount === 1 ? 'curve' : 'curves'} on the graph</p>
			{/if}
		</Section>
	{:else}
		<Section label={node.name}>
			<p class="overline kind" style:color={NODE_GROUP_COLORS[kind.group]}>{kind.label} node</p>
			<h3 class="section-title title">{node.name}</h3>
			<p class="note">{kind.help}</p>
			{#if node.problem}<p class="note problem">{node.problem}</p>{/if}
		</Section>

		{#if step && item}
			<Section>
				<StepSettings {step} {item} {library} {compensations} />
				<div class="actions"><button class="text-button" onclick={takeOut}>Take this step out</button></div>
			</Section>
		{:else if item}
			<Section><CurvePopover {item} {library} {sources} {compensations} /></Section>
		{:else if node.kind === 'graph'}
			<Section>
				{#each library.items as each (each.id)}
					<div class="graph-row">
						<Swatch color={library.colorOf(each)} dashed={each.dashed} band={each.kind === 'bounds'} />
						<span class="name" title={each.name}>{each.name}</span>
						<Segmented value={each.display} choices={SHOW_CHOICES} label="Show {each.name}" onchange={(display: Display) => library.change(each.id, { display })} />
					</div>
				{:else}
					<p class="note">No curves yet. Add one from the palette.</p>
				{/each}
			</Section>
		{:else if node.kind === 'autoEq'}
			<div class="eq">
				<GoalSection {library} {goals} />
				<SoftwareSection {studio} {setup} />
				<ResultSection {studio} />
				<Section><div class="actions"><button class="text-button" onclick={onopeneq}>Open in EQ</button></div></Section>
			</div>
		{:else if node.kind === 'export'}
			<Section>
				<div class="actions">
					<button bind:this={exportButton} class="main-button" disabled={!studio.solution} onclick={() => (showExport = !showExport)}>Export</button>
				</div>
				{#if !studio.solution}<p class="note">Solve the EQ first, in the Auto EQ node.</p>{/if}
			</Section>
		{/if}

		{#if item}
			<Section title="Output">
				<div class="output">
					<Swatch color={library.colorOf(item)} dashed={item.dashed} band={item.kind === 'bounds'} />
					<span class="name">c{item.tag}, {item.name}</span>
					<span class="quiet">{library.shownAs(item) === 'hidden' ? 'hidden' : 'on graph'}</span>
				</div>
			</Section>
		{/if}
	{/if}
</aside>

<ExportPopover {studio} anchor={exportButton} bind:open={showExport} />

<style>
	.inspector {
		width: 330px;
		flex: none;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--surface-1);
		--field-label-width: 74px;
	}
	.kind {
		margin-bottom: var(--space-2);
	}
	.title {
		margin-bottom: var(--space-3);
		overflow-wrap: anywhere;
	}
	.note {
		margin: 0;
	}
	.note + .note {
		margin-top: 8px;
	}
	.problem {
		margin: 6px 0 0;
	}
	.actions {
		display: flex;
		gap: 4px;
		margin: 6px -8px 0;
	}
	.actions .main-button {
		margin-left: 8px;
	}
	.graph-row,
	.output {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
	}
	.name {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.quiet {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.eq {
		display: contents;
		--field-label-width: 52px;
	}
</style>
