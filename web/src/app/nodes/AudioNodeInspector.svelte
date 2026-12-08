<script lang="ts">
	// An audio node's settings: its name, what it does, where its sound goes, and the settings of
	// its kind. An EQ node picks its preset and opens to show the curve work behind it.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import NumberInput from '../ui/NumberInput.svelte';
	import Select from '../ui/Select.svelte';
	import Icon from '../ui/Icon.svelte';
	import { NODE_GROUP_COLORS, NODE_KINDS } from './nodeKinds';
	import { DESKTOP_ONLY_KINDS, INPUT_KINDS, type AudioNodeData } from '../../lib/audioRouting';
	import { numberOrNull } from '../../lib/numberText';
	import type { AudioGraph } from '../../lib/audioGraph.svelte';
	import type { Presets } from '../../lib/presets.svelte';

	let { node, audioGraph, presets, onopen, onopenEqScreen }: { node: AudioNodeData; audioGraph: AudioGraph; presets: Presets; onopen: () => void; onopenEqScreen: () => void } = $props();

	const FOLLOWS_PICK = '';
	const NOWHERE = '';
	const MIN_GAIN_DB = -40;
	const MAX_GAIN_DB = 20;

	const kind = $derived(NODE_KINDS[node.kind]);
	const sendsTo = $derived(audioGraph.wires.filter((wire) => wire.from === node.id).map((wire) => audioGraph.find(wire.to)).filter((each) => each !== undefined));
	const takesFrom = $derived(audioGraph.wires.filter((wire) => wire.to === node.id).map((wire) => audioGraph.find(wire.from)).filter((each) => each !== undefined));
	/** Nodes this one can send to: anything but inputs, itself and what it already feeds. */
	const destinations = $derived(audioGraph.nodes.filter((each) => each.id !== node.id && !INPUT_KINDS.has(each.kind) && !sendsTo.includes(each)));
	const presetChoices = $derived([
		{ value: FOLLOWS_PICK, label: 'The one picked on the EQ screen' },
		{ group: 'Presets', choices: presets.all.map((preset) => ({ value: preset.id, label: preset.device ? `${preset.name}, ${preset.device}` : preset.name })) },
	]);
</script>

<aside class="inspector" aria-label="Inspector">
	<Section label={node.name}>
		<p class="overline kind" style:color={NODE_GROUP_COLORS[kind.group]}>{kind.label} node</p>
		<NumberInput kind="text" label="Node name" value={node.name} onchange={(name) => name && audioGraph.change(node.id, { name })} />
		<p class="note">{kind.help}</p>
		{#if DESKTOP_ONLY_KINDS.has(node.kind)}<p class="note problem">This runs in the desktop app. In the browser it's part of the plan, and no sound goes through it.</p>{/if}
	</Section>

	{#if node.kind === 'eq'}
		<Section title="Preset">
			<Select ariaLabel="Preset" value={node.presetId ?? FOLLOWS_PICK} choices={presetChoices} onchange={(id) => audioGraph.change(node.id, { presetId: id || null })} />
			<div class="actions">
				<button class="text-button" onclick={onopen}>Open the group<Icon name="chevronRight" size={12} /></button>
				<button class="text-button" onclick={onopenEqScreen}>Edit on the EQ screen</button>
			</div>
		</Section>
	{:else if node.kind === 'gain'}
		<Section>
			<Field label="Gain">
				<NumberInput
					label="Gain"
					unit="dB"
					value={node.gainDb ?? 0}
					onchange={(text) => {
						const gain = numberOrNull(text);
						if (gain !== null) audioGraph.change(node.id, { gainDb: Math.min(MAX_GAIN_DB, Math.max(MIN_GAIN_DB, gain)) });
					}}
				/>
			</Field>
		</Section>
	{/if}

	{#if !INPUT_KINDS.has(node.kind)}
		<Section title="Takes sound from">
			{#each takesFrom as source (source.id)}
				<div class="wire">
					<span class="name">{source.name}</span>
					<button class="bare-icon" aria-label="Disconnect {source.name}" title="Disconnect" onclick={() => audioGraph.disconnect(source.id, node.id)}><Icon name="close" size={12} /></button>
				</div>
			{:else}
				<p class="note">Nothing yet. Pick another node and send its sound here.</p>
			{/each}
		</Section>
	{/if}
	{#if node.kind !== 'output'}
		<Section title="Sends sound to">
			{#each sendsTo as destination (destination.id)}
				<div class="wire">
					<span class="name">{destination.name}</span>
					<button class="bare-icon" aria-label="Disconnect {destination.name}" title="Disconnect" onclick={() => audioGraph.disconnect(node.id, destination.id)}><Icon name="close" size={12} /></button>
				</div>
			{/each}
			{#if destinations.length > 0}
				<Select
					ariaLabel="Send sound to"
					value={NOWHERE}
					choices={[{ value: NOWHERE, label: 'Send it to...', disabled: true }, ...destinations.map((each) => ({ value: each.id, label: each.name }))]}
					onchange={(id) => id && audioGraph.connect(node.id, id)}
				/>
			{/if}
		</Section>
	{/if}

	<Section>
		<div class="actions"><button class="text-button" onclick={() => audioGraph.remove(node.id)}>Remove this node</button></div>
	</Section>
</aside>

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
		margin-bottom: var(--space-3);
	}
	.wire {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 26px;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.actions {
		display: flex;
		gap: var(--space-2);
		margin: var(--space-3) calc(-1 * var(--space-4)) 0;
	}
	.actions .text-button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.note + .note {
		margin-top: var(--space-3);
	}
</style>
