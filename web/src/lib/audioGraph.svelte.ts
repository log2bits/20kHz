// The audio graph the user builds in Nodes. It starts as the player
// through the EQ to the output, which is what the browser can run. The desktop app's inputs and
// effects can be added too, and show what they'll do once it exists.

import { playerPath, templateSetup, type AudioNodeData, type AudioNodeKind, type AudioSetup, type AudioWire, type TemplateId } from './audioRouting';

const NEW_NAMES: Record<AudioNodeKind, string> = {
	player: 'Player',
	virtualDevice: 'Virtual device',
	app: 'App',
	mic: 'Microphone',
	speakersInFront: 'Speakers in front',
	eq: 'EQ',
	gain: 'Gain',
	mix: 'Mix',
	output: 'Output',
};

const newId = () => crypto.randomUUID();


export class AudioGraph {
	nodes = $state<AudioNodeData[]>([]);
	wires = $state<AudioWire[]>([]);
	/** What the browser's player goes through, which the player follows. */
	readonly playerPath = $derived(playerPath({ nodes: this.nodes, wires: this.wires }));

	constructor() {
		const setup = templateSetup('browser', newId);
		this.nodes = setup.nodes;
		this.wires = setup.wires;
	}

	find(id: string | null): AudioNodeData | undefined {
		return this.nodes.find((node) => node.id === id);
	}

	add(kind: AudioNodeKind): AudioNodeData {
		const node: AudioNodeData = { id: newId(), kind, name: NEW_NAMES[kind] };
		if (kind === 'eq') node.presetId = null;
		if (kind === 'gain') node.gainDb = 0;
		this.nodes.push(node);
		return node;
	}

	change(id: string, change: Partial<Omit<AudioNodeData, 'id' | 'kind'>>): void {
		const node = this.find(id);
		if (!node) return;
		Object.assign(node, change);
	}

	remove(id: string): void {
		this.nodes = this.nodes.filter((node) => node.id !== id);
		this.wires = this.wires.filter((wire) => wire.from !== id && wire.to !== id);
	}

	/** Sends `from` into `to`, unless that's already so or would feed a node into itself. */
	connect(from: string, to: string): void {
		if (from === to || this.wires.some((wire) => wire.from === from && wire.to === to) || this.reaches(to, from)) return;
		this.wires.push({ from, to });
	}

	disconnect(from: string, to: string): void {
		this.wires = this.wires.filter((wire) => wire.from !== from || wire.to !== to);
	}

	/** Replaces everything with a template's setup. */
	useTemplate(template: TemplateId): void {
		const setup = templateSetup(template, newId);
		this.nodes = setup.nodes;
		this.wires = setup.wires;
	}

	/** Whether sound from `from` gets to `to` along the wires. */
	private reaches(from: string, to: string): boolean {
		const seen = new Set<string>();
		const queue = [from];
		while (queue.length > 0) {
			const id = queue.shift()!;
			if (id === to) return true;
			if (seen.has(id)) continue;
			seen.add(id);
			queue.push(...this.wires.filter((wire) => wire.from === id).map((wire) => wire.to));
		}
		return false;
	}

}
