<script lang="ts">
	// One node on the canvas: its kind, its name, a line about it, and its ports. Pressing on it
	// picks it, and dragging moves it. The Player node has play and pause, since EQ is the only
	// workspace with the full player.
	import { NODE_GROUP_COLORS, NODE_KINDS } from './nodeKinds';
	import { inputY, NODE_WIDTH, outputY, type Placed } from './nodeLayout';
	import Icon from '../ui/Icon.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { placed, picked, lit, player, onpress, onopen }: { placed: Placed; picked: boolean; lit: boolean; player: Player; onpress: (event: PointerEvent) => void; onopen: () => void } = $props();

	const node = $derived(placed.node);
	const kind = $derived(NODE_KINDS[node.kind]);
	const named = $derived(node.inputs.length > 1 || node.kind === 'graph');
	/** A source starts a chain, so it takes nothing in. An expression takes what it reads. */
	const SOURCE_KINDS = new Set(['measurement', 'target', 'bounds', 'player', 'virtualDevice', 'app', 'mic', 'libraryGroup']);
	const inputPorts = $derived(SOURCE_KINDS.has(node.kind) ? 0 : node.kind === 'expression' ? node.inputs.length : Math.max(1, node.inputs.length));
</script>

<div
	class="node"
	class:picked
	class:lit
	class:desktop-only={node.desktopOnly}
	style:left="{placed.x}px"
	style:top="{placed.y}px"
	style:width="{NODE_WIDTH}px"
	style:height="{placed.height}px"
	style:--kind-color={NODE_GROUP_COLORS[kind.group]}
	role="button"
	tabindex="0"
	aria-pressed={picked}
	aria-label="{kind.label}: {node.name}"
	onpointerdown={onpress}
	ondblclick={() => node.opens && onopen()}
	onkeydown={(event) => event.key === 'Enter' && node.opens && onopen()}
>
	<div class="kind">{kind.label}{#if node.opens}<span class="opens" title="A group. Double-click to open it.">Open<Icon name="chevronRight" size={12} /></span>{/if}</div>
	<div class="name" class:mono={node.kind === 'expression' || node.kind === 'smooth'} title={node.name}>
		{#if node.color}<span class="swatch" style:background={node.color}></span>{/if}{node.name}
		{#if node.kind === 'player'}
			<!-- Its own press, so playing doesn't start dragging the node. -->
			<button class="play" aria-label={player.playing ? 'Pause' : 'Play'} onpointerdown={(event) => event.stopPropagation()} onclick={() => player.toggle()}>
				<Icon name={player.playing ? 'pause' : 'play'} size={12} />
			</button>
		{/if}
	</div>
	{#if node.problem}
		<div class="detail problem" title={node.problem}>{node.problem}</div>
	{:else if !named}
		<div class="detail" title={node.detail}>{node.detail}</div>
	{/if}
	{#if named}
		{#each node.inputs as input, port (port)}
			<div class="port-label" style:top="{inputY(node, port)}px">
				{#if input.color}<span class="swatch" style:background={input.color}></span>{/if}{input.label}
			</div>
		{/each}
	{/if}
	{#each { length: inputPorts }, port (port)}
		<span class="port input" style:top="{inputY(node, port)}px"></span>
	{/each}
	{#if node.hasOutput}<span class="port output" style:top="{outputY(node)}px"></span>{/if}
</div>

<style>
	.node {
		position: absolute;
		padding: var(--gap) var(--inset);
		background: var(--surface-1);
		border: 0;
		box-shadow: var(--edge);
		border-radius: var(--radius-control);
		cursor: grab;
		user-select: none;
		touch-action: none;
	}
	.node:hover {
		box-shadow: var(--edge-hover);
	}
	.lit {
		box-shadow: var(--edge-hover);
	}
	.picked,
	.picked:hover {
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.desktop-only {
		background: none;
		border: 1px dashed var(--line-strong);
		box-shadow: none;
		color: var(--text-off);
	}
	.kind {
		color: var(--kind-color);
		font-size: var(--size-caption);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.desktop-only .kind {
		color: var(--text-off);
	}
	.name,
	.detail {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.name {
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
	}
	.mono {
		font-family: var(--font-numbers);
		font-size: var(--size-body);
	}
	.detail {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.play {
		width: 20px;
		height: 20px;
		margin-left: auto;
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		border: 0;
		border-radius: 999px;
		background: var(--text-main);
		color: var(--surface-0);
		cursor: pointer;
	}
	.problem {
		color: var(--warning-text);
	}
	.swatch {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
	}
	.port-label {
		position: absolute;
		left: var(--inset);
		right: var(--inset);
		display: flex;
		align-items: center;
		gap: var(--icon-gap);
		transform: translateY(-50%);
		font-size: var(--size-small);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.port {
		position: absolute;
		width: 8px;
		height: 8px;
		margin-top: calc(-1 * var(--gap));
		border: 1.5px solid var(--text-quiet);
		border-radius: 50%;
		background: var(--surface-0);
	}
	.input {
		left: -4px;
	}
	.output {
		right: -4px;
	}
	.picked .port {
		border-color: var(--accent);
	}
	.opens {
		float: right;
		display: inline-flex;
		align-items: center;
		gap: var(--gap);
		color: var(--text-quiet);
		text-transform: none;
		letter-spacing: 0;
	}
</style>
