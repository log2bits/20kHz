// The top level of Nodes: the audio graph drawn as cards, plus the Library's curves as one
// group off to the side. An EQ node is a group too, and opening it shows its curve work.

import { columnsOf, DESKTOP_ONLY_KINDS, INPUT_KINDS } from '../../lib/audioRouting';
import type { AudioGraph } from '../../lib/audioGraph.svelte';
import type { Presets } from '../../lib/presets.svelte';
import type { ProjectGraph, ProjectNode, Wire } from './projectGraph';

export const LIBRARY_GROUP_ID = 'library-group';
const FOLLOWS_PICK = 'Follows the EQ screen';

export interface AudioLevelContext {
	audioGraph: AudioGraph;
	presets: Presets;
	/** What the player is playing, for its card. */
	playerSource: string;
	/** How many curves the Library has, for its group's card. */
	curveCount: number;
}

export function audioLevel({ audioGraph, presets, playerSource, curveCount }: AudioLevelContext): ProjectGraph {
	const columns = columnsOf({ nodes: audioGraph.nodes, wires: audioGraph.wires });
	const rowsTaken = new Map<number, number>();
	const nextRow = (column: number) => {
		const row = rowsTaken.get(column) ?? 0;
		rowsTaken.set(column, row + 1);
		return row;
	};

	const nodes: ProjectNode[] = audioGraph.nodes.map((node) => {
		const column = columns.get(node.id) ?? 0;
		const incoming = audioGraph.wires.filter((wire) => wire.to === node.id).length;
		return {
			id: node.id,
			kind: node.kind,
			itemId: null,
			name: node.name,
			detail: detailOf(node.kind, node.presetId, node.gainDb, presets, playerSource),
			column,
			row: nextRow(column),
			inputs: INPUT_KINDS.has(node.kind) ? [] : node.kind === 'mix' ? Array.from({ length: Math.max(2, incoming) }, (_, port) => ({ label: `In ${port + 1}` })) : [],
			hasOutput: node.kind !== 'output',
			desktopOnly: DESKTOP_ONLY_KINDS.has(node.kind),
			opens: node.kind === 'eq' ? 'eq' : undefined,
		};
	});

	// Each wire into a mix takes the next of its ports.
	const portsUsed = new Map<string, number>();
	const desktopOnly = (id: string) => nodes.find((node) => node.id === id)?.desktopOnly ?? false;
	const wires: Wire[] = audioGraph.wires.map((wire) => {
		const port = portsUsed.get(wire.to) ?? 0;
		portsUsed.set(wire.to, port + 1);
		return { from: wire.from, to: wire.to, port, desktopOnly: desktopOnly(wire.from) || desktopOnly(wire.to) };
	});

	const rows = Math.max(1, ...rowsTaken.values());
	nodes.push({
		id: LIBRARY_GROUP_ID,
		kind: 'libraryGroup',
		itemId: null,
		name: `${curveCount} ${curveCount === 1 ? 'curve' : 'curves'}`,
		detail: 'measurements and targets',
		column: 0,
		row: rows + 1,
		inputs: [],
		hasOutput: false,
		desktopOnly: false,
		opens: 'library',
	});
	return { nodes, wires, rows: rows + 2 };
}

function detailOf(kind: ProjectNode['kind'], presetId: string | null | undefined, gainDb: number | undefined, presets: Presets, playerSource: string): string {
	switch (kind) {
		case 'player':
			return playerSource;
		case 'eq':
			return presetId ? (presets.find(presetId)?.name ?? 'Preset gone') : FOLLOWS_PICK;
		case 'gain':
			return `${(gainDb ?? 0) > 0 ? '+' : ''}${(gainDb ?? 0).toFixed(1)} dB`;
		case 'output':
			return 'This computer';
		case 'speakersInFront':
			return 'HRTF, 30 degrees each side';
		default:
			return DESKTOP_ONLY_KINDS.has(kind as never) ? 'Desktop app' : '';
	}
}
