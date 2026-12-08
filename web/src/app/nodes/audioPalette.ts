// The "Add node" list at the top level: the audio nodes, and templates that build a whole
// setup at once. A new node goes after the picked one, so building a chain is a few clicks.
import { DESKTOP_ONLY_KINDS, INPUT_KINDS, TEMPLATES, type AudioNodeKind } from '../../lib/audioRouting';
import type { AudioGraph } from '../../lib/audioGraph.svelte';
import { NODE_KINDS } from './nodeKinds';
import type { PaletteGroup } from './paletteEntries';

const GROUPS: { group: PaletteGroup['group']; label: string; kinds: AudioNodeKind[] }[] = [
	{ group: 'source', label: 'Inputs', kinds: ['player', 'virtualDevice', 'app', 'mic'] },
	{ group: 'shape', label: 'Effects', kinds: ['eq', 'gain', 'speakersInFront'] },
	{ group: 'math', label: 'Mix', kinds: ['mix'] },
	{ group: 'out', label: 'Outputs', kinds: ['output'] },
];
const DESKTOP_NOTE = ' Shown here so a setup can be planned. It runs in the desktop app.';

export function audioPaletteGroups(audioGraph: AudioGraph, pickedId: string | null, pick: (id: string) => void, fit: () => void): PaletteGroup[] {
	const picked = audioGraph.find(pickedId);
	const add = (kind: AudioNodeKind) => {
		const node = audioGraph.add(kind);
		// Inputs start chains, so only effects and outputs go after the picked node.
		// An effect goes between the picked node and what it fed. An output is one more branch.
		if (picked && picked.kind !== 'output' && !INPUT_KINDS.has(kind)) {
			if (kind !== 'output') {
				for (const wire of audioGraph.wires.filter((each) => each.from === picked.id)) {
					audioGraph.disconnect(wire.from, wire.to);
					audioGraph.connect(node.id, wire.to);
				}
			}
			audioGraph.connect(picked.id, node.id);
		}
		pick(node.id);
	};
	return [
		...GROUPS.map(({ group, label, kinds }) => ({
			group,
			label,
			entries: kinds.map((kind) => ({
				label: NODE_KINDS[kind].label,
				title: NODE_KINDS[kind].help + (DESKTOP_ONLY_KINDS.has(kind) ? DESKTOP_NOTE : '') + (picked && !INPUT_KINDS.has(kind) ? ` Goes after ${picked.name}.` : ''),
				disabled: false,
				run: () => add(kind),
			})),
		})),
		{
			group: 'template',
			label: 'Start from a template',
			entries: TEMPLATES.map((template) => ({
				label: template.name,
				title: `${template.title}. Replaces what's here.`,
				disabled: false,
				run: () => {
					audioGraph.useTemplate(template.id);
					fit();
				},
			})),
		},
	];
}
