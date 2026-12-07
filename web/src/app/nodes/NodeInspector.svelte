<script lang="ts">
	// The picked node's settings on the right, and which curve comes out of it.
	import CurvePopover from '../graph/CurvePopover.svelte';
	import ExportPopover from '../eq/ExportPopover.svelte';
	import GoalSection from '../eq/GoalSection.svelte';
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
		compensations,
		nodeCount,
		onstepremoved,
		onopeneq,
	}: {
		node: ProjectNode | undefined;
		library: Library;
		sources: Sources;
		studio: Studio;
		setup: Setup;
		compensations: NamedCurve[];
		nodeCount: number;
		onstepremoved: (itemId: string, step: StepKind) => void;
		onopeneq: () => void;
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
		<section>
			<h3>Inspector</h3>
			<p class="help">Pick a node to see its settings. Everything here is the same project as Compare and EQ, drawn as a graph.</p>
			<p class="help numbers">{nodeCount} nodes, {shownCount} curves on the graph</p>
		</section>
	{:else}
		<section>
			<div class="kind" style:color={NODE_GROUP_COLORS[kind.group]}>{kind.label} node</div>
			<h3 class="title">{node.name}</h3>
			<p class="help">{kind.help}</p>
			{#if node.problem}<p class="problem">{node.problem}</p>{/if}
		</section>

		{#if step && item}
			<section>
				<StepSettings {step} {item} {library} {compensations} />
				<div class="actions"><button class="text-button" onclick={takeOut}>Take this step out</button></div>
			</section>
		{:else if item}
			{#if item.kind === 'expression'}
				<section>
					<label class="expression">
						<span>Expression</span>
						<input class="numbers" value={item.expression} spellcheck="false" onchange={(event) => library.change(item.id, { expression: event.currentTarget.value })} />
					</label>
				</section>
			{/if}
			<section class="curve"><CurvePopover {item} {library} {sources} {compensations} /></section>
		{:else if node.kind === 'graph'}
			<section>
				{#each library.items as each (each.id)}
					<div class="graph-row">
						<Swatch color={library.colorOf(each)} dashed={each.dashed} band={each.kind === 'bounds'} />
						<span class="name" title={each.name}>{each.name}</span>
						<Segmented value={each.display} choices={SHOW_CHOICES} label="Show {each.name}" onchange={(display: Display) => library.change(each.id, { display })} />
					</div>
				{:else}
					<p class="help">No curves yet. Add one from the palette.</p>
				{/each}
			</section>
		{:else if node.kind === 'autoEq'}
			<div class="eq">
				<GoalSection {library} {sources} />
				<SoftwareSection {studio} {setup} />
				<ResultSection {studio} />
				<section><div class="actions"><button class="text-button" onclick={onopeneq}>Open in EQ</button></div></section>
			</div>
		{:else if node.kind === 'export'}
			<section>
				<div class="actions">
					<button bind:this={exportButton} class="main-button" disabled={!studio.solution} onclick={() => (showExport = !showExport)}>Export</button>
				</div>
				{#if !studio.solution}<p class="help">Solve the EQ first, in the Auto EQ node.</p>{/if}
			</section>
		{/if}

		{#if item}
			<section>
				<h4>Output</h4>
				<div class="output">
					<Swatch color={library.colorOf(item)} dashed={item.dashed} band={item.kind === 'bounds'} />
					<span class="name">c{item.tag}, {item.name}</span>
					<span class="quiet">{library.shownAs(item) === 'hidden' ? 'hidden' : 'on graph'}</span>
				</div>
			</section>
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
		border-left: 1px solid var(--line-soft);
		--field-label-width: 74px;
	}
	.inspector :global(section) {
		display: flex;
		flex-direction: column;
		padding: 12px 16px 14px;
		border-bottom: 1px solid var(--line-soft);
	}
	.inspector :global(h3) {
		margin: 0 0 6px;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.kind,
	h4 {
		margin: 0 0 4px;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	h4 {
		color: var(--text-quiet);
	}
	.title {
		overflow-wrap: anywhere;
	}
	.help {
		margin: 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.45;
	}
	.help + .help {
		margin-top: 8px;
	}
	.problem {
		margin: 6px 0 0;
		color: var(--warning-text);
		font-size: var(--size-small);
	}
	.actions {
		display: flex;
		gap: 4px;
		margin: 6px -8px 0;
	}
	.actions .main-button {
		margin-left: 8px;
	}
	.expression {
		display: flex;
		flex-direction: column;
		gap: 4px;
		color: var(--text-quiet);
	}
	.expression input {
		height: 30px;
		padding: 0 8px;
		background: var(--field);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-control);
		color: var(--text-main);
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
